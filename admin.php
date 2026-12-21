<?php
/**
 * Admin stock Casa Dessert — session PHP + mot de passe (hash dans config.php).
 * Vérification de session : chaque action protégée contrôle $_SESSION['admin_ok'].
 */
declare(strict_types=1);

require_once __DIR__ . '/includes/init_public.php';

$configFile = __DIR__ . '/config/config.php';
if (!is_readable($configFile)) {
    http_response_code(500);
    echo 'Créez config/config.php à partir de config.example.php';
    exit;
}
/** @var array $appCfg */
$appCfg = require $configFile;
$adminHash = (string) ($appCfg['admin_password_hash'] ?? '');

try {
    $pdo = require __DIR__ . '/config/db.php';
} catch (Throwable $e) {
    http_response_code(500);
    echo 'Base de données non configurée.';
    exit;
}

require_once __DIR__ . '/includes/ensure_box_supreme.php';
require_once __DIR__ . '/includes/ensure_new_flavors.php';
require_once __DIR__ . '/includes/ensure_stock_levels.php';
tiramii_ensure_new_flavors($pdo);
tiramii_ensure_box_supreme($pdo);
tiramii_ensure_stock_levels_for_all_products($pdo);

require_once __DIR__ . '/includes/pro_b2b.php';
require_once __DIR__ . '/includes/ensure_pro_prices.php';
require_once __DIR__ . '/includes/pro_accounts.php';
tiramii_ensure_pro_tables($pdo);
tiramii_ensure_pro_price_column($pdo);
tiramii_ensure_pro_account_tables($pdo);
require_once __DIR__ . '/includes/admin_livreur_helpers.php';
require_once __DIR__ . '/includes/admin_orders_delete.php';

$proClientFilter = isset($_GET['pro_client']) ? mb_substr(trim((string) $_GET['pro_client']), 0, 255) : '';

if (!empty($_SESSION['admin_ok']) && isset($_GET['download_pro_invoice'])) {
    tiramii_admin_pro_invoice_download($pdo);
}
if (!empty($_SESSION['admin_ok']) && isset($_GET['export_pro_ca_csv'])) {
    tiramii_admin_pro_ca_csv_export($pdo);
}

/**
 * True si la migration « validation commande » a été appliquée (colonne validated_at).
 */
function tiramii_admin_orders_has_validated_at(PDO $pdo): bool
{
    try {
        $st = $pdo->query("SHOW COLUMNS FROM `orders` LIKE 'validated_at'");
        return $st !== false && $st->fetch(PDO::FETCH_ASSOC) !== false;
    } catch (Throwable) {
        return false;
    }
}

function tiramii_admin_day_heading(string $dayKey): string
{
    $tz = new DateTimeZone('Europe/Paris');
    $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $dayKey, $tz);
    if ($dt === false) {
        return $dayKey;
    }
    $names = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

    return ucfirst($names[(int) $dt->format('w')]) . ' ' . $dt->format('d/m/Y');
}

$errors = [];
$success = '';
if (!empty($_SESSION['admin_flash_success'])) {
    $success = (string) $_SESSION['admin_flash_success'];
    unset($_SESSION['admin_flash_success']);
}

// Déconnexion
if (isset($_GET['logout'])) {
    unset($_SESSION['admin_ok']);
    header('Location: admin.php');
    exit;
}

// Connexion
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['admin_login'])) {
    if (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } elseif ($adminHash === '') {
        $errors[] = 'Définissez admin_password_hash dans config.php (voir DEPLOYMENT.md).';
    } elseif (!password_verify((string) ($_POST['password'] ?? ''), $adminHash)) {
        $errors[] = 'Mot de passe incorrect.';
    } else {
        $_SESSION['admin_ok'] = true;
        header('Location: admin.php');
        exit;
    }
}

// Mise à jour stock (protégé)
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['save_stock'])) {
    if (empty($_SESSION['admin_ok'])) {
        http_response_code(403);
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $pdo->beginTransaction();
        try {
            $upd = $pdo->prepare(
                'INSERT INTO stock_levels (product_id, quantity) VALUES (?, ?)
                 ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)'
            );
            foreach ($_POST['stock'] ?? [] as $pid => $qty) {
                $pid = preg_replace('/[^a-z0-9_]/i', '', (string) $pid);
                if ($pid === '') {
                    continue;
                }
                $q = (int) $qty;
                if ($q < 0) {
                    $q = 0;
                }
                if ($q > 99999) {
                    $q = 99999;
                }
                $upd->execute([$pid, $q]);
            }
            if (!empty($_POST['price_pro']) && is_array($_POST['price_pro'])) {
                try {
                    $stNull = $pdo->prepare('UPDATE products SET price_pro_eur = NULL WHERE id = ?');
                    $stSet = $pdo->prepare('UPDATE products SET price_pro_eur = ? WHERE id = ?');
                    foreach ($_POST['price_pro'] as $pidRaw => $rawVal) {
                        $pid = preg_replace('/[^a-z0-9_]/i', '', (string) $pidRaw);
                        if ($pid === '') {
                            continue;
                        }
                        $t = trim((string) $rawVal);
                        if ($t === '') {
                            $stNull->execute([$pid]);
                        } else {
                            $n = (float) str_replace(',', '.', str_replace(' ', '', $t));
                            if ($n > 0 && $n <= 999.99) {
                                $stSet->execute([round($n, 2), $pid]);
                            }
                        }
                    }
                } catch (Throwable) {
                    /* colonne absente */
                }
            }
            $pdo->commit();
            $success = 'Stock enregistré.';
        } catch (Throwable $e) {
            $pdo->rollBack();
            $errors[] = 'Erreur lors de l\'enregistrement.';
        }
    }
}

// Validation / suspension compte pro
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['pro_account_approve'])) {
    if (empty($_SESSION['admin_ok'])) {
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $aid = (int) ($_POST['pro_account_id'] ?? 0);
        if ($aid < 1) {
            $errors[] = 'Compte invalide.';
        } else {
            try {
                $pdo->prepare('UPDATE pro_accounts SET status = \'active\' WHERE id = ?')->execute([$aid]);
                $_SESSION['admin_flash_success'] = 'Compte pro activé.';
                header('Location: admin.php?tab=pro');
                exit;
            } catch (Throwable) {
                $errors[] = 'Mise à jour impossible.';
            }
        }
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['pro_account_suspend'])) {
    if (empty($_SESSION['admin_ok'])) {
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $aid = (int) ($_POST['pro_account_id'] ?? 0);
        if ($aid < 1) {
            $errors[] = 'Compte invalide.';
        } else {
            try {
                $pdo->prepare('UPDATE pro_accounts SET status = \'suspended\' WHERE id = ?')->execute([$aid]);
                $_SESSION['admin_flash_success'] = 'Compte pro suspendu.';
                header('Location: admin.php?tab=pro');
                exit;
            } catch (Throwable) {
                $errors[] = 'Mise à jour impossible.';
            }
        }
    }
}

// Supprimer toutes les commandes d’un jour (Europe/Paris)
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['delete_orders_day'])) {
    if (empty($_SESSION['admin_ok'])) {
        http_response_code(403);
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $dayKey = tiramii_admin_livreur_parse_day(
            isset($_POST['orders_day']) ? (string) $_POST['orders_day'] : null,
            new DateTimeZone('Europe/Paris')
        );
        $ids = tiramii_admin_order_ids_for_day($pdo, $dayKey, new DateTimeZone('Europe/Paris'));
        if ($ids === []) {
            $errors[] = 'Aucune commande pour ce jour.';
        } else {
            try {
                $n = tiramii_admin_delete_orders_for_day($pdo, $dayKey, new DateTimeZone('Europe/Paris'));
                $_SESSION['admin_flash_success'] = $n . ' commande(s) supprimée(s) pour le '
                    . tiramii_admin_day_heading($dayKey) . ' (#' . implode(', #', $ids) . ').';
            } catch (Throwable) {
                $errors[] = 'Suppression impossible : ' . $e->getMessage();
            }
        }
        if ($errors === []) {
            header('Location: admin.php');
            exit;
        }
    }
}

// Marquer une commande comme validée (livraison / traitement terminé)
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['validate_order'])) {
    if (empty($_SESSION['admin_ok'])) {
        http_response_code(403);
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $oid = (int) ($_POST['order_id'] ?? 0);
        if ($oid < 1) {
            $errors[] = 'Commande invalide.';
        } elseif (!tiramii_admin_orders_has_validated_at($pdo)) {
            $errors[] = 'La colonne SQL validated_at est absente. Dans phpMyAdmin, exécutez : ALTER TABLE orders ADD COLUMN validated_at DATETIME NULL DEFAULT NULL AFTER created_at;';
        } else {
            $st = $pdo->prepare('UPDATE orders SET validated_at = NOW() WHERE id = ? AND validated_at IS NULL');
            $st->execute([$oid]);
            if ($st->rowCount() === 0) {
                $chk = $pdo->prepare('SELECT 1 FROM orders WHERE id = ?');
                $chk->execute([$oid]);
                if (!$chk->fetch()) {
                    $errors[] = 'Commande introuvable.';
                } else {
                    $_SESSION['admin_flash_success'] = 'La commande #' . $oid . ' était déjà marquée comme validée.';
                }
            } else {
                $_SESSION['admin_flash_success'] = 'Commande #' . $oid . ' marquée comme validée.';
            }
            if ($errors === []) {
                $returnTab = trim((string) ($_POST['return_tab'] ?? ''));
                if ($returnTab === 'livreur') {
                    $returnJour = tiramii_admin_livreur_parse_day(
                        isset($_POST['return_jour']) ? (string) $_POST['return_jour'] : null,
                        new DateTimeZone('Europe/Paris')
                    );
                    $q = 'tab=livreur&jour=' . rawurlencode($returnJour);
                    if (isset($_POST['return_fait']) && (string) $_POST['return_fait'] === '1') {
                        $q .= '&fait=1';
                    }
                    header('Location: admin.php?' . $q . '#livreur-' . $oid);
                } else {
                    header('Location: admin.php#order-' . $oid);
                }
                exit;
            }
        }
    }
}

// Ajout colonne validated_at depuis l’admin (évite phpMyAdmin si les droits MySQL le permettent)
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['apply_validated_at_migration'])) {
    if (empty($_SESSION['admin_ok'])) {
        http_response_code(403);
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } elseif (tiramii_admin_orders_has_validated_at($pdo)) {
        $_SESSION['admin_flash_success'] = 'La colonne validated_at est déjà en place.';
        header('Location: admin.php');
        exit;
    } else {
        $alterOk = false;
        try {
            $pdo->exec('ALTER TABLE orders ADD COLUMN validated_at DATETIME NULL DEFAULT NULL AFTER created_at');
            $alterOk = true;
        } catch (Throwable) {
            /* droits ALTER refusés sur certains hébergeurs */
        }
        if (!$alterOk) {
            $errors[] = 'La migration automatique a échoué (droits MySQL ou hébergeur). Utilisez phpMyAdmin avec la commande ci-dessous.';
        } else {
            try {
                $pdo->exec('CREATE INDEX idx_validated ON orders (validated_at)');
            } catch (Throwable) {
                /* index peut déjà exister */
            }
            $_SESSION['admin_flash_success'] = 'Base à jour : vous pouvez marquer les commandes comme validées.';
            header('Location: admin.php');
            exit;
        }
    }
}

// ——— Espace Pro (CA restaurants + factures) ———
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['add_pro_ca'])) {
    if (empty($_SESSION['admin_ok'])) {
        http_response_code(403);
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $rest = mb_substr(trim((string) ($_POST['pro_restaurant'] ?? '')), 0, 255);
        if ($rest === '') {
            $errors[] = 'Indiquez le nom du restaurant (ou du client pro).';
        } else {
            $parsed = tiramii_pro_parse_amount_eur((string) ($_POST['pro_amount'] ?? ''));
            if (!$parsed['ok']) {
                $errors[] = $parsed['message'];
            } else {
                $d = trim((string) ($_POST['pro_ca_date'] ?? ''));
                if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) {
                    $errors[] = 'Date invalide.';
                } else {
                    $note = mb_substr(trim((string) ($_POST['pro_note'] ?? '')), 0, 500);
                    try {
                        $ins = $pdo->prepare(
                            'INSERT INTO pro_ca_entries (restaurant_name, amount_eur, ca_date, note, created_at)
                             VALUES (?,?,?,?, NOW())'
                        );
                        $ins->execute([$rest, $parsed['amount'], $d, $note]);
                        $_SESSION['admin_flash_success'] = 'CA pro enregistré.';
                        $pcCa = mb_substr(trim((string) ($_POST['pro_client'] ?? '')), 0, 255);
                        header('Location: ' . tiramii_pro_admin_tab_url($pcCa));
                        exit;
                    } catch (Throwable) {
                        $errors[] = 'Impossible d’enregistrer (vérifiez que les tables « pro » existent).';
                    }
                }
            }
        }
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['add_pro_ca_bulk'])) {
    if (empty($_SESSION['admin_ok'])) {
        http_response_code(403);
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $bulkMonth = trim((string) ($_POST['pro_bulk_month'] ?? ''));
        $bulkDate = tiramii_pro_month_end_date($bulkMonth);
        $bulkNames = is_array($_POST['pro_bulk_name'] ?? null) ? $_POST['pro_bulk_name'] : [];
        $bulkAmounts = is_array($_POST['pro_bulk_amount'] ?? null) ? $_POST['pro_bulk_amount'] : [];
        $toInsert = [];
        if ($bulkDate === null) {
            $errors[] = 'Mois invalide.';
        } else {
            foreach ($bulkNames as $i => $bn) {
                $bn = mb_substr(trim((string) $bn), 0, 255);
                $raw = trim((string) ($bulkAmounts[$i] ?? ''));
                if ($bn === '' || $raw === '') {
                    continue;
                }
                $parsed = tiramii_pro_parse_amount_eur($raw);
                if (!$parsed['ok']) {
                    $errors[] = $bn . ' : ' . $parsed['message'];
                    continue;
                }
                $toInsert[] = [$bn, $parsed['amount']];
            }
            if ($errors === [] && $toInsert === []) {
                $errors[] = 'Aucun montant saisi.';
            }
        }
        if ($errors === []) {
            try {
                $pdo->beginTransaction();
                $ins = $pdo->prepare(
                    'INSERT INTO pro_ca_entries (restaurant_name, amount_eur, ca_date, note, created_at)
                     VALUES (?,?,?,?, NOW())'
                );
                foreach ($toInsert as [$bn, $amount]) {
                    $ins->execute([$bn, $amount, $bulkDate, 'Saisie du mois ' . $bulkMonth]);
                }
                $pdo->commit();
                $_SESSION['admin_flash_success'] = count($toInsert) . ' montant(s) enregistré(s) pour ' . $bulkMonth . '.';
                header('Location: ' . tiramii_pro_admin_tab_url('') . '&ca_annee=' . substr($bulkMonth, 0, 4) . '#ca-annee');
                exit;
            } catch (Throwable) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                $errors[] = 'Impossible d’enregistrer (vérifiez que les tables « pro » existent).';
            }
        }
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['delete_pro_ca'])) {
    if (empty($_SESSION['admin_ok'])) {
        http_response_code(403);
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $id = (int) ($_POST['pro_ca_id'] ?? 0);
        if ($id < 1) {
            $errors[] = 'Ligne invalide.';
        } else {
            try {
                $pdo->prepare('DELETE FROM pro_ca_entries WHERE id = ?')->execute([$id]);
                $_SESSION['admin_flash_success'] = 'Ligne CA supprimée.';
                $pcCaDel = mb_substr(trim((string) ($_POST['pro_client'] ?? '')), 0, 255);
                header('Location: ' . tiramii_pro_admin_tab_url($pcCaDel));
                exit;
            } catch (Throwable) {
                $errors[] = 'Suppression impossible.';
            }
        }
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['upload_pro_invoice'])) {
    if (empty($_SESSION['admin_ok'])) {
        http_response_code(403);
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $restInv = mb_substr(trim((string) ($_POST['invoice_restaurant'] ?? '')), 0, 255);
        if ($restInv === '') {
            $errors[] = 'Indiquez le restaurant ou le client pro rattaché à cette facture.';
        } else {
        $note = mb_substr(trim((string) ($_POST['invoice_note'] ?? '')), 0, 500);
        $f = $_FILES['invoice_pdf'] ?? null;
        if (!is_array($f) || !isset($f['error']) || (int) $f['error'] !== UPLOAD_ERR_OK) {
            $errors[] = 'Choisis un fichier PDF valide (max. 10 Mo).';
        } elseif ((int) ($f['size'] ?? 0) > 10 * 1024 * 1024) {
            $errors[] = 'Fichier trop volumineux (max. 10 Mo).';
        } else {
            $orig = mb_substr((string) ($f['name'] ?? 'facture.pdf'), 0, 255);
            $ext = strtolower(pathinfo($orig, PATHINFO_EXTENSION));
            if ($ext !== 'pdf') {
                $errors[] = 'Seuls les fichiers PDF sont acceptés.';
            } else {
                $mime = 'application/pdf';
                if (class_exists('finfo')) {
                    $fi = new finfo(FILEINFO_MIME_TYPE);
                    $detected = $fi->file((string) $f['tmp_name']);
                    if (is_string($detected) && strpos($detected, 'application/') === 0) {
                        $mime = $detected;
                    }
                }
                $stored = bin2hex(random_bytes(16)) . '.pdf';
                $dir = tiramii_pro_data_dir();
                if (!is_dir($dir) && !@mkdir($dir, 0755, true)) {
                    $errors[] = 'Impossible de créer le dossier de stockage.';
                } else {
                    $dest = $dir . '/' . $stored;
                    if (!@move_uploaded_file((string) $f['tmp_name'], $dest)) {
                        $errors[] = 'Échec de l’enregistrement du fichier.';
                    } else {
                        try {
                            $ins = $pdo->prepare(
                                'INSERT INTO pro_invoices (restaurant_name, original_name, stored_name, mime_type, size_bytes, note, uploaded_at)
                                 VALUES (?,?,?,?,?,?, NOW())'
                            );
                            $ins->execute([$restInv, $orig, $stored, $mime, (int) $f['size'], $note]);
                            $_SESSION['admin_flash_success'] = 'Facture enregistrée.';
                            header('Location: ' . tiramii_pro_admin_tab_url($restInv));
                            exit;
                        } catch (Throwable) {
                            @unlink($dest);
                            $errors[] = 'Erreur base de données à l’enregistrement.';
                        }
                    }
                }
            }
        }
        }
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['delete_pro_invoice'])) {
    if (empty($_SESSION['admin_ok'])) {
        http_response_code(403);
        $errors[] = 'Non authentifié.';
    } elseif (!csrf_verify(csrf_token_from_request())) {
        $errors[] = 'Jeton CSRF invalide.';
    } else {
        $id = (int) ($_POST['pro_invoice_id'] ?? 0);
        if ($id < 1) {
            $errors[] = 'Facture invalide.';
        } else {
            try {
                $st = $pdo->prepare('SELECT stored_name FROM pro_invoices WHERE id = ?');
                $st->execute([$id]);
                $row = $st->fetch(PDO::FETCH_ASSOC);
                if (!$row) {
                    $errors[] = 'Facture introuvable.';
                } else {
                    $base = basename((string) $row['stored_name']);
                    if (preg_match('/^[a-f0-9]{32}\.pdf$/i', $base) === 1) {
                        $path = tiramii_pro_data_dir() . '/' . $base;
                        if (is_file($path)) {
                            @unlink($path);
                        }
                    }
                    $pdo->prepare('DELETE FROM pro_invoices WHERE id = ?')->execute([$id]);
                    $_SESSION['admin_flash_success'] = 'Facture supprimée.';
                    $pcAfterDel = mb_substr(trim((string) ($_POST['pro_client'] ?? '')), 0, 255);
                    header('Location: ' . tiramii_pro_admin_tab_url($pcAfterDel));
                    exit;
                }
            } catch (Throwable) {
                $errors[] = 'Suppression impossible.';
            }
        }
    }
}

$loggedIn = !empty($_SESSION['admin_ok']);

try {
    $products = $pdo->query(
        'SELECT p.id, p.name, p.price_eur, p.price_pro_eur, COALESCE(s.quantity, 0) AS quantity
         FROM products p
         LEFT JOIN stock_levels s ON s.product_id = p.id
         ORDER BY p.sort_order ASC, p.id ASC'
    )->fetchAll(PDO::FETCH_ASSOC);
} catch (Throwable) {
    $products = $pdo->query(
        'SELECT p.id, p.name, p.price_eur, NULL AS price_pro_eur, COALESCE(s.quantity, 0) AS quantity
         FROM products p
         LEFT JOIN stock_levels s ON s.product_id = p.id
         ORDER BY p.sort_order ASC, p.id ASC'
    )->fetchAll(PDO::FETCH_ASSOC);
}

$ordersList = [];
$orderItemsByOrder = [];
$ordersHasValidatedAt = false;
$ordersHasProAccountId = false;
if ($loggedIn) {
    $ordersHasValidatedAt = tiramii_admin_orders_has_validated_at($pdo);
    $ordersHasProAccountId = tiramii_orders_has_pro_account_id($pdo);
    $orderSelectCols = 'id, first_name, last_name, phone, address_line, zip, city, delivery_time, note,
        payment_method, total_eur, created_at';
    if ($ordersHasProAccountId) {
        $orderSelectCols .= ', pro_account_id';
    }
    if ($ordersHasValidatedAt) {
        $orderSelectCols .= ', validated_at';
    }
    try {
        $ordersList = $pdo
            ->query(
                'SELECT ' . $orderSelectCols . '
                 FROM orders
                 ORDER BY created_at DESC, id DESC
                 LIMIT 200'
            )
            ->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable) {
        $ordersList = [];
    }
    if (!$ordersHasValidatedAt) {
        foreach ($ordersList as $k => $row) {
            $ordersList[$k]['validated_at'] = null;
        }
    }

    if ($ordersList !== []) {
        $ids = array_map('intval', array_column($ordersList, 'id'));
        $inList = implode(',', $ids);
        $itemRows = $pdo
            ->query(
                "SELECT order_id, product_label, quantity, unit_price_eur, box_label
                 FROM order_items WHERE order_id IN ($inList) ORDER BY id ASC"
            )
            ->fetchAll(PDO::FETCH_ASSOC);
        foreach ($itemRows as $r) {
            $oid = (int) $r['order_id'];
            if (!isset($orderItemsByOrder[$oid])) {
                $orderItemsByOrder[$oid] = [];
            }
            $orderItemsByOrder[$oid][] = $r;
        }
    }
}

$adminTzParis = new DateTimeZone('Europe/Paris');

/** @var array<string, array{orders: list<array<string, mixed>>, ca: float, count: int}> */
$ordersGroupedByDay = [];
if ($ordersList !== []) {
    foreach ($ordersList as $o) {
        $raw = (string) ($o['created_at'] ?? '');
        $ts = strtotime($raw);
        if ($ts === false) {
            $ts = time();
        }
        $d = (new DateTimeImmutable('@' . $ts))->setTimezone($adminTzParis);
        $dayKey = $d->format('Y-m-d');
        if (!isset($ordersGroupedByDay[$dayKey])) {
            $ordersGroupedByDay[$dayKey] = ['orders' => [], 'ca' => 0.0, 'count' => 0];
        }
        $ordersGroupedByDay[$dayKey]['orders'][] = $o;
        $ordersGroupedByDay[$dayKey]['ca'] += (float) $o['total_eur'];
        $ordersGroupedByDay[$dayKey]['count']++;
    }
}

$ordersPeriodCa = 0.0;
foreach ($ordersGroupedByDay as $bucket) {
    $ordersPeriodCa += $bucket['ca'];
}

$tabParam = isset($_GET['tab']) ? (string) $_GET['tab'] : '';
$adminTab = in_array($tabParam, ['pro', 'stats', 'livreur'], true) ? $tabParam : 'particulier';

$livreurDay = '';
$livreurOrders = [];
$livreurOrderItems = [];
$livreurPrevDay = '';
$livreurNextDay = '';
$livreurShowDone = isset($_GET['fait']) && (string) $_GET['fait'] === '1';
if ($loggedIn && $adminTab === 'livreur') {
    $livreurDay = tiramii_admin_livreur_parse_day(isset($_GET['jour']) ? (string) $_GET['jour'] : null, $adminTzParis);
    [$livreurPrevDay, $livreurNextDay] = tiramii_admin_livreur_adjacent_days($livreurDay, $adminTzParis);
    $livHasVal = tiramii_admin_orders_has_validated_at($pdo);
    $livHasPro = tiramii_orders_has_pro_account_id($pdo);
    $livreurOrders = tiramii_admin_fetch_orders_for_livreur_day($pdo, $livreurDay, $adminTzParis, $livHasVal, $livHasPro);
    if (!$livreurShowDone && $livHasVal) {
        $livreurOrders = array_values(array_filter(
            $livreurOrders,
            static function (array $o): bool {
                $v = $o['validated_at'] ?? null;

                return $v === null || $v === '' || (string) $v === '0000-00-00 00:00:00';
            }
        ));
    }
    if ($livreurOrders !== []) {
        $livreurOrderItems = tiramii_admin_fetch_order_items_by_ids(
            $pdo,
            array_map('intval', array_column($livreurOrders, 'id'))
        );
    }
}

$proCaEntries = [];
$proInvoices = [];
$proInvoiceClientNames = [];
$proCaYearRows = [];
$proCaCurrentYear = (int) (new DateTimeImmutable('now', $adminTzParis))->format('Y');
$proCaYear = isset($_GET['ca_annee']) ? (int) $_GET['ca_annee'] : $proCaCurrentYear;
if ($proCaYear < 2020 || $proCaYear > $proCaCurrentYear + 1) {
    $proCaYear = $proCaCurrentYear;
}
$proQuoteRequests = [];
if ($loggedIn) {
    try {
        $proCaEntries = $pdo
            ->query(
                'SELECT id, restaurant_name, amount_eur, ca_date, note, created_at
                 FROM pro_ca_entries ORDER BY ca_date DESC, id DESC LIMIT 150'
            )
            ->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable) {
        $proCaEntries = [];
    }
    try {
        $stCaYear = $pdo->prepare(
            'SELECT restaurant_name, MONTH(ca_date) AS m, SUM(amount_eur) AS total_eur
             FROM pro_ca_entries
             WHERE YEAR(ca_date) = ?
             GROUP BY restaurant_name, MONTH(ca_date)'
        );
        $stCaYear->execute([$proCaYear]);
        $proCaYearRows = $stCaYear->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable) {
        $proCaYearRows = [];
    }
    try {
        $proInvoiceClientNames = tiramii_pro_distinct_client_names($pdo);
    } catch (Throwable) {
        $proInvoiceClientNames = [];
    }
    try {
        if ($proClientFilter !== '') {
            $stInv = $pdo->prepare(
                'SELECT id, restaurant_name, original_name, size_bytes, note, uploaded_at
                 FROM pro_invoices WHERE restaurant_name = ?
                 ORDER BY uploaded_at DESC, id DESC LIMIT 80'
            );
            $stInv->execute([$proClientFilter]);
            $proInvoices = $stInv->fetchAll(PDO::FETCH_ASSOC);
        } else {
            $proInvoices = $pdo
                ->query(
                    'SELECT id, restaurant_name, original_name, size_bytes, note, uploaded_at
                     FROM pro_invoices ORDER BY uploaded_at DESC, id DESC LIMIT 80'
                )
                ->fetchAll(PDO::FETCH_ASSOC);
        }
    } catch (Throwable) {
        $proInvoices = [];
    }

    $proQuoteRequests = [];
    try {
        $proQuoteRequests = $pdo
            ->query(
                'SELECT id, company_name, contact_name, email, phone, estimated_total_eur, has_sur_devis, created_at, lines_json, message
                 FROM pro_quote_requests ORDER BY id DESC LIMIT 100'
            )
            ->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable) {
        $proQuoteRequests = [];
    }

    $statsFlavorsAll = [];
    $statsFlavors90d = [];
    $statsOrdersTotal = 0;
    try {
        $statsOrdersTotal = (int) $pdo->query('SELECT COUNT(*) FROM orders')->fetchColumn();
    } catch (Throwable) {
        $statsOrdersTotal = 0;
    }
    try {
        $statsFlavorsAll = $pdo
            ->query(
                'SELECT oi.product_id, MAX(oi.product_label) AS product_label, SUM(oi.quantity) AS qty_sum,
                        COUNT(DISTINCT oi.order_id) AS orders_count
                 FROM order_items oi
                 INNER JOIN orders o ON o.id = oi.order_id
                 GROUP BY oi.product_id
                 ORDER BY qty_sum DESC'
            )
            ->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable) {
        $statsFlavorsAll = [];
    }
    try {
        $statsFlavors90d = $pdo
            ->query(
                'SELECT oi.product_id, MAX(oi.product_label) AS product_label, SUM(oi.quantity) AS qty_sum,
                        COUNT(DISTINCT oi.order_id) AS orders_count
                 FROM order_items oi
                 INNER JOIN orders o ON o.id = oi.order_id
                 WHERE o.created_at >= DATE_SUB(NOW(), INTERVAL 90 DAY)
                 GROUP BY oi.product_id
                 ORDER BY qty_sum DESC'
            )
            ->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable) {
        $statsFlavors90d = [];
    }
}

$payLabelsAdmin = [
    'cash' => 'Espèces',
    'virement' => 'Virement bancaire',
    'wero' => 'Wero',
];

$csrf = csrf_token();
?>
<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Casa Dessert — Admin</title>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&family=Playfair+Display:wght@400;600&display=swap" rel="stylesheet">
<style>
:root{--v:#d4c4b0;--vd:#A68966;--vk:#1a1a1a;--bg:#F9F9F7;--card:#ffffff;--ok:#2e7d32;--danger:#d64545}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Montserrat',sans-serif;background:linear-gradient(180deg,#f7f5f0 0%,#ebe4d9 100%);color:var(--vk);min-height:100vh}
.header{padding:28px 20px 10px;max-width:980px;margin:0 auto}
.brand{display:flex;align-items:center;gap:12px;font-family:'Montserrat',sans-serif;font-size:1.25rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase}
.logo{width:42px;height:42px;border:2px solid var(--vd);border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--vd)}
.brand-logo-wrap{display:flex;align-items:center;justify-content:center}
.brand-logo-img--admin{height:auto;max-height:56px;width:auto;max-width:220px;object-fit:contain;display:block;filter:drop-shadow(0 1px 4px rgba(26,26,26,.08))}
.sub{margin-top:8px;color:#6b635c}
.wrap{max-width:980px;margin:0 auto;padding:20px}
.card{background:var(--card);border-radius:24px;box-shadow:0 18px 50px rgba(26,26,26,.08);padding:22px}
.topbar{display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap;margin-bottom:16px}
.badge{background:#ede8df;color:var(--vd);padding:8px 12px;border-radius:999px;font-size:.86rem;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-top:18px}
.item{border:1px solid #e5e0d6;border-radius:18px;padding:16px;background:#fff}
.item h3{font-size:1rem;margin-bottom:6px}
.muted{font-size:.88rem;color:#5c574f}
.row{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-top:14px}
input[type=number],input[type=password]{width:100%;padding:12px 14px;border:1.5px solid #d8d0c4;border-radius:14px;font-size:1rem;color:var(--vk)}
.qty{width:110px !important}
button,.btn-link{border:none;border-radius:999px;padding:13px 18px;font-weight:700;font-family:'Montserrat',sans-serif;cursor:pointer;text-decoration:none;display:inline-block}
.primary{background:var(--vk);color:#fff}
.secondary{background:#e8e4dc;color:var(--vd)}
.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:22px}
.helper{margin-top:14px;font-size:.9rem;color:#6b635c;line-height:1.5}
.alert-ok{color:var(--ok);font-weight:700;margin-bottom:12px}
.alert-bad{color:var(--danger);font-weight:700;margin-bottom:8px}
.lock{max-width:460px;margin:10vh auto 0;padding:20px}
.lock .card{padding:28px}
.lock h1{font-family:'Playfair Display',serif;font-size:2rem;margin-bottom:8px}
.small{font-size:.82rem;color:#5c574f}
code{background:#f0ebe4;padding:2px 6px;border-radius:8px}
@media (max-width:640px){.topbar{align-items:flex-start} .actions button{width:100%} .qty{width:96px !important}}
.stack{display:flex;flex-direction:column;gap:22px}
.order-block{border:1px solid #e5e0d6;border-radius:18px;margin-top:12px;overflow:hidden;background:#f7f6f2}
.order-block summary{cursor:pointer;list-style:none;padding:14px 16px;font-weight:600;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;background:#f0ebe4}
.order-block summary::-webkit-details-marker{display:none}
.order-block summary::after{content:'▾';margin-left:auto;color:var(--vd);font-size:.85rem}
.order-block[open] summary::after{content:'▴'}
.order-meta{font-size:.82rem;font-weight:500;color:#5c574f}
.order-body{padding:16px 18px 18px;border-top:1px solid #e5e0d6}
.dl-grid{display:grid;grid-template-columns:140px 1fr;gap:6px 14px;font-size:.9rem}
.dl-grid dt{color:#5c574f;font-weight:500}
.dl-grid dd{word-break:break-word}
.order-lines{width:100%;border-collapse:collapse;margin-top:14px;font-size:.86rem}
.order-lines th,.order-lines td{padding:8px 10px;text-align:left;border-bottom:1px solid #e5e0d6}
.order-lines th{color:#5c574f;font-weight:600;background:#f7f5f0}
.order-lines .num{text-align:right;white-space:nowrap}
.empty-orders{color:#5c574f;font-size:.92rem;padding:12px 0}
.status-pill{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:.72rem;font-weight:700;letter-spacing:.02em;text-transform:uppercase}
.status-pending{background:#fff3e0;color:#e65100}
.status-done{background:#e8f5e9;color:#2e7d32}
.btn-small{padding:10px 16px;font-size:.86rem;border-radius:999px}
.order-actions{margin-top:16px;padding-top:14px;border-top:1px dashed #d5cdc2}
.summary-badges{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.order-day-group{margin-top:20px}
.order-day-group:first-of-type{margin-top:4px}
.order-day-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px 16px;padding:12px 16px;background:linear-gradient(90deg,#e8e4dc,#f5f3ef);border-radius:16px;border:1px solid #d5cdc2;margin-bottom:12px}
.order-day-head h3{font-size:1.08rem;font-weight:700;color:var(--vk);font-family:'Playfair Display',serif;margin:0}
.order-day-head .day-count{font-size:.86rem;color:#5c574f}
.order-day-head .day-ca{margin-left:auto;font-size:.95rem;color:var(--vd)}
.order-period-ca{margin:0 0 14px;padding:12px 16px;background:#f7f5f0;border-radius:14px;border:1px solid #e5e0d6;font-size:.95rem;color:var(--vk)}
@media (max-width:640px){.order-day-head .day-ca{margin-left:0;width:100%}}
.admin-tabs{display:flex;gap:8px;margin-top:14px;padding:5px;background:#e8e4dc;border-radius:999px;width:fit-content;max-width:100%;flex-wrap:wrap}
.admin-tabs a{padding:10px 20px;border-radius:999px;text-decoration:none;font-weight:600;color:var(--vd);font-size:.9rem}
.admin-tabs a.active{background:var(--vk);color:#fff}
.admin-tabs a:not(.active):hover{background:rgba(255,255,255,.65)}
.alerts-wrap{margin-top:4px}
.pro-table{width:100%;border-collapse:collapse;margin-top:12px;font-size:.86rem}
.pro-table th,.pro-table td{padding:8px 10px;text-align:left;border-bottom:1px solid #e5e0d6;vertical-align:top}
.pro-table th{background:#f7f5f0;color:#5c574f;font-weight:600}
.pro-table .num{text-align:right;white-space:nowrap}
.pro-month-total td{background:#f0ebe4;font-weight:600}
.form-row-pro{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media(max-width:700px){.form-row-pro{grid-template-columns:1fr}}
.ca-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:14px 0 6px}
.ca-kpi{background:#f7f5f0;border-radius:16px;padding:14px 16px}
.ca-kpi .lbl{font-size:.78rem;color:#6d665c}
.ca-kpi .val{font-family:'Playfair Display',serif;font-size:1.45rem;font-weight:700;color:var(--vk);margin-top:4px}
.ca-kpi .sub{font-size:.76rem;color:#6d665c;margin-top:4px}
.ca-kpi.warn{background:#fdecea}
.ca-kpi.warn .val{color:var(--danger)}
.ca-progress{height:8px;background:#e5e0d6;border-radius:999px;margin-top:8px;overflow:hidden}
.ca-progress span{display:block;height:100%;background:var(--vd)}
.ca-year-nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ca-grid-wrap{overflow-x:auto;margin-top:10px}
.ca-grid{min-width:820px;font-size:.8rem}
.ca-grid th,.ca-grid td{padding:7px 6px}
.ca-grid td.zero{color:#c9c2b6}
.ca-grid td.best{background:#eef6ee;font-weight:600}
.ca-grid tfoot td{background:#f0ebe4;font-weight:700}
.ca-grid .client{position:sticky;left:0;background:#fff;font-weight:600;white-space:nowrap}
.ca-grid tfoot .client{background:#f0ebe4}
.ca-up{color:var(--ok);font-weight:700}
.ca-down{color:var(--danger);font-weight:700}
.ca-chart{display:grid;grid-template-columns:repeat(12,1fr);gap:8px;height:170px;align-items:end;margin:16px 0 6px;padding:10px 12px;background:#f7f5f0;border-radius:16px}
.ca-bar{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;min-width:0}
.ca-bar .bar{width:70%;max-width:42px;background:var(--v);border-radius:8px 8px 3px 3px;min-height:2px}
.ca-bar.ref .bar{background:var(--vd)}
.ca-bar .amt{font-size:.68rem;color:#6d665c;margin-bottom:4px;white-space:nowrap}
.ca-bar .m{font-size:.7rem;color:#6d665c;margin-top:6px}
.ca-alerts{background:#fff7e8;border:1px solid #f1dfb8;border-radius:16px;padding:12px 16px;margin:12px 0;font-size:.86rem}
.ca-alerts ul{margin:8px 0 0;padding-left:0;list-style:none;display:grid;gap:6px}
.ca-pill-absent{background:var(--danger);color:#fff}
.ca-pill-baisse{background:#f0a23b;color:#fff}
.ca-bulk{margin:12px 0;border:1px solid #e5e0d6;border-radius:16px;padding:12px 16px}
.ca-bulk summary{cursor:pointer;font-weight:600;color:var(--vk)}
.ca-bulk form{margin-top:12px}
.ca-bulk select{width:100%;padding:10px 12px;border:1.5px solid #d8d0c4;border-radius:12px;font:inherit;background:#fff}
.ca-bulk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px 16px;margin:12px 0}
.ca-bulk-row{display:grid;grid-template-columns:1fr 100px;align-items:center;gap:4px 10px;font-size:.86rem}
.ca-bulk-row input[type=text]{padding:8px 10px;border-radius:10px}
.ca-bulk-row small{grid-column:1 / -1;color:#9a9286;font-size:.74rem;min-height:0}
.form-group-pro{margin-bottom:12px}
.form-group-pro label{display:block;font-size:.78rem;font-weight:600;color:var(--vd);text-transform:uppercase;letter-spacing:.04em;margin-bottom:5px}
.form-group-pro input,.form-group-pro textarea{width:100%;padding:10px 12px;border:1.5px solid #d8d0c4;border-radius:12px;font-size:.95rem;color:var(--vk)}
.stats-table{width:100%;border-collapse:collapse;margin-top:12px;font-size:.88rem}
.stats-table th,.stats-table td{padding:10px 12px;text-align:left;border-bottom:1px solid #e5e0d6;vertical-align:middle}
.stats-table th{background:#f7f5f0;color:#5c574f;font-weight:600}
.stats-table .num{text-align:right;white-space:nowrap}
.stats-table .rank{width:40px;font-weight:700;color:var(--vd)}
.stat-bar-cell{min-width:120px}
.stat-bar-track{height:10px;border-radius:999px;background:#e8e4dc;overflow:hidden;margin-top:6px}
.stat-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,var(--vd),var(--v));min-width:4px}
.stats-pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:.72rem;font-weight:700;background:#ede8df;color:var(--vd)}
.stats-pill.box{background:#fff8e6;color:#b8860b}
.livreur-toolbar{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin:16px 0 18px;padding:14px 16px;background:#f7f5f0;border-radius:16px;border:1px solid #e5e0d6}
.livreur-toolbar label{font-size:.82rem;font-weight:600;color:var(--vd)}
.livreur-toolbar input[type=date]{padding:10px 12px;border:1.5px solid #d8d0c4;border-radius:12px;font-size:.95rem}
.livreur-toolbar .day-nav{display:flex;gap:8px;flex-wrap:wrap}
.livreur-card{border:1px solid #e5e0d6;border-radius:18px;padding:16px 18px;margin-top:14px;background:#fff}
.livreur-card.is-done{opacity:.72;background:#f9faf8}
.livreur-card-head{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-bottom:10px}
.livreur-card-head h3{margin:0;font-size:1.05rem;font-family:'Playfair Display',serif}
.livreur-card-meta{font-size:.82rem;color:#5c574f}
.livreur-actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.livreur-actions a{padding:10px 16px;border-radius:999px;font-weight:700;font-size:.86rem;text-decoration:none}
.livreur-actions a.tel{background:#e3f2fd;color:#1565c0}
.livreur-actions a.waze{background:#e3f2fd;color:#1565c0}
.livreur-address{font-size:1rem;line-height:1.45;margin:8px 0 4px;font-weight:600}
.livreur-items{font-size:.88rem;color:#5c574f;line-height:1.45;margin-top:8px;padding-top:8px;border-top:1px dashed #e5e0d6}
.livreur-note{font-size:.86rem;margin-top:8px;padding:10px 12px;background:#fff8e1;border-radius:12px;border:1px solid #ffe082}
.livreur-empty{padding:20px 0;color:#5c574f}
@media print{.header,.admin-tabs,.livreur-toolbar,.order-actions,form{display:none!important} .livreur-card{break-inside:avoid;page-break-inside:avoid}}
</style>
</head>
<body>

<?php if (!$loggedIn): ?>
<div class="lock">
  <div class="card">
    <h1>Connexion admin</h1>
    <p class="sub">Accès réservé à Casa Dessert — stock et commandes.</p>
    <?php foreach ($errors as $err): ?>
      <p class="alert-bad"><?= h($err) ?></p>
    <?php endforeach; ?>
    <form method="post" action="admin.php">
      <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
      <input type="password" name="password" placeholder="Mot de passe admin" required>
      <div class="actions"><button type="submit" name="admin_login" value="1" class="primary">Entrer</button></div>
    </form>
    <p class="helper">Configure <code>admin_password_hash</code> dans <code>config/config.php</code> (voir DEPLOYMENT.md).</p>
  </div>
</div>
<?php else: ?>
<div class="header">
  <div class="brand"><?= brand_logo_markup('admin') ?></div>
  <p class="sub"><strong>Particuliers</strong> (stock + commandes) · <strong>Livreur</strong> (tournée du jour) · <strong>Stats</strong> · <strong>Pro</strong> (B2B).</p>
  <nav class="admin-tabs" aria-label="Sections admin">
    <a href="admin.php" class="<?= $adminTab === 'particulier' ? 'active' : '' ?>">Particuliers</a>
    <a href="admin.php?tab=livreur" class="<?= $adminTab === 'livreur' ? 'active' : '' ?>">Livreur</a>
    <a href="admin.php?tab=stats" class="<?= $adminTab === 'stats' ? 'active' : '' ?>" title="Uniquement les commandes particuliers sur le site">Stats</a>
    <a href="admin.php?tab=pro" class="<?= $adminTab === 'pro' ? 'active' : '' ?>">Pro</a>
  </nav>
  <p class="small"><a class="btn-link secondary" href="index.php">← Site</a> &nbsp; <a class="btn-link secondary" href="admin.php?logout=1">Déconnexion</a></p>
</div>
<div class="wrap alerts-wrap">
  <?php if ($success !== ''): ?><p class="alert-ok"><?= h($success) ?></p><?php endif; ?>
  <?php foreach ($errors as $err): ?><p class="alert-bad"><?= h($err) ?></p><?php endforeach; ?>
</div>
<?php if ($adminTab === 'particulier'): ?>
<div class="wrap stack">
  <div class="card">
    <div class="topbar">
      <div>
        <div class="badge">📦 Gestion du stock</div>
        <p class="helper">Le site client lit le même stock. <strong>999</strong> = illimité : dans ce cas le stock <strong>ne diminue pas</strong> à la commande (réservé aux démos ou au lancement). Pour un décompte réel, mets une quantité <strong>strictement inférieure à 999</strong> (ex. 20, 50).</p>
      </div>
    </div>
    <form method="post" action="admin.php">
      <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
      <div class="grid">
        <?php foreach ($products as $p): ?>
        <div class="item">
          <h3><?= h($p['name']) ?></h3>
          <div class="muted">Prix public : <?= h(number_format((float) $p['price_eur'], 2, ',', '')) ?>€ — id <?= h($p['id']) ?></div>
          <div class="muted">Stock actuel : <strong><?= (int) $p['quantity'] === 999 ? 'Illimité' : h((string) (int) $p['quantity']) ?></strong></div>
          <div class="row">
            <label class="muted" for="stock-<?= h($p['id']) ?>">Nouveau stock</label>
            <input class="qty" type="number" name="stock[<?= h($p['id']) ?>]" id="stock-<?= h($p['id']) ?>" min="0" step="1" value="<?= (int) $p['quantity'] ?>">
          </div>
          <div class="row">
            <label class="muted" for="price-pro-<?= h($p['id']) ?>">Prix pro (€)</label>
            <input class="qty" type="text" name="price_pro[<?= h($p['id']) ?>]" id="price-pro-<?= h($p['id']) ?>" inputmode="decimal" placeholder="vide = sur devis" value="<?php
              $ppv = $p['price_pro_eur'] ?? null;
              echo $ppv !== null && $ppv !== '' ? h(number_format((float) $ppv, 2, '.', '')) : '';
            ?>">
          </div>
        </div>
        <?php endforeach; ?>
      </div>
      <div class="actions">
        <button type="submit" name="save_stock" value="1" class="primary">💾 Enregistrer</button>
      </div>
    </form>
  </div>

  <div class="card">
    <div class="topbar">
      <div>
        <div class="badge">📋 Commandes</div>
        <p class="helper">Les <?= count($ordersList) ?> dernières commandes (max. 200), regroupées <strong>par jour</strong> (fuseau Europe/Paris). Le <strong>CA du jour</strong> est la somme des totaux des commandes de ce jour. Clique sur une commande pour le détail.</p>
      </div>
    </div>
    <?php if ($loggedIn && !$ordersHasValidatedAt): ?>
      <div class="alert-bad" style="margin-bottom:14px;padding:14px;border-radius:14px;background:#ffebee;border:1px solid #ffcdd2;font-size:.9rem;line-height:1.45;color:#b71c1c">
        <strong>Migration SQL requise</strong> pour activer le bouton « Commande validée ».
        <form method="post" action="admin.php" style="margin:12px 0 8px;display:flex;flex-wrap:wrap;gap:10px;align-items:center">
          <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
          <button type="submit" name="apply_validated_at_migration" value="1" class="primary btn-small">Appliquer la mise à jour automatiquement</button>
        </form>
        <span style="opacity:.95">Sinon, dans phpMyAdmin → SQL :</span><br>
        <code style="display:block;margin-top:6px;font-size:.78rem;word-break:break-all;color:#1a1a1a;background:#fff;padding:8px 10px;border-radius:10px">ALTER TABLE orders ADD COLUMN validated_at DATETIME NULL DEFAULT NULL AFTER created_at;</code>
      </div>
    <?php endif; ?>
    <?php if ($ordersList === []): ?>
      <p class="empty-orders">Aucune commande enregistrée pour l’instant.</p>
    <?php else: ?>
      <p class="order-period-ca">
        <strong>CA cumulé</strong> (commandes affichées) : <?= h(number_format($ordersPeriodCa, 2, ',', ' ')) ?> €
        — <?= (int) count($ordersList) ?> commande<?= count($ordersList) > 1 ? 's' : '' ?> sur <?= (int) count($ordersGroupedByDay) ?> jour<?= count($ordersGroupedByDay) > 1 ? 's' : '' ?>
      </p>
      <?php foreach ($ordersGroupedByDay as $dayKey => $bucket): ?>
      <div class="order-day-group">
        <div class="order-day-head">
          <h3><?= h(tiramii_admin_day_heading($dayKey)) ?></h3>
          <span class="day-count"><?= (int) $bucket['count'] ?> commande<?= $bucket['count'] > 1 ? 's' : '' ?></span>
          <span class="day-ca">CA jour : <strong><?= h(number_format($bucket['ca'], 2, ',', ' ')) ?> €</strong></span>
          <form method="post" action="admin.php" style="margin-left:auto" onsubmit="return confirm('Supprimer définitivement toutes les commandes du <?= h(tiramii_admin_day_heading($dayKey)) ?> ?');">
            <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
            <input type="hidden" name="orders_day" value="<?= h($dayKey) ?>">
            <button type="submit" name="delete_orders_day" value="1" class="secondary btn-small" style="padding:6px 12px;color:#b71c1c;border:1px solid #ffcdd2">Supprimer ce jour</button>
          </form>
        </div>
      <?php foreach ($bucket['orders'] as $o):
          $oid = (int) $o['id'];
          $items = $orderItemsByOrder[$oid] ?? [];
          $pay = $payLabelsAdmin[(string) $o['payment_method']] ?? (string) $o['payment_method'];
          $when = '—';
          if ((string) ($o['created_at'] ?? '') !== '') {
              $ts = strtotime((string) $o['created_at']);
              if ($ts !== false) {
                  $when = (new DateTimeImmutable('@' . $ts))->setTimezone($adminTzParis)->format('d/m/Y \à H:i');
              }
          }
          $fullName = trim((string) $o['first_name'] . ' ' . (string) $o['last_name']);
          $validatedRaw = $o['validated_at'] ?? null;
          $isValidated = $validatedRaw !== null && $validatedRaw !== '' && (string) $validatedRaw !== '0000-00-00 00:00:00';
          $validatedTs = $isValidated ? strtotime((string) $validatedRaw) : false;
          $whenValidated = ($validatedTs !== false && $validatedTs > 0)
              ? (new DateTimeImmutable('@' . $validatedTs))->setTimezone($adminTzParis)->format('d/m/Y \à H:i')
              : '';
          ?>
      <details class="order-block" id="order-<?= (int) $oid ?>">
        <summary>
          <span class="summary-badges">
            <span>#<?= (int) $oid ?></span>
            <?php
            $isProOrd = $ordersHasProAccountId && isset($o['pro_account_id']) && (int) $o['pro_account_id'] > 0;
            ?>
            <?php if ($isProOrd): ?>
              <span class="status-pill" style="background:#1a237e;color:#fff">PRO</span>
            <?php endif; ?>
            <?php if ($isValidated): ?>
              <span class="status-pill status-done">Validée</span>
            <?php else: ?>
              <span class="status-pill status-pending">En attente</span>
            <?php endif; ?>
          </span>
          <span><?= h($fullName !== '' ? $fullName : (string) $o['first_name']) ?></span>
          <span class="order-meta"><?= h($when) ?></span>
          <span class="order-meta"><?= h(number_format((float) $o['total_eur'], 2, ',', ' ')) ?> €</span>
        </summary>
        <div class="order-body">
          <dl class="dl-grid">
            <dt>Prénom</dt><dd><?= h((string) $o['first_name']) ?></dd>
            <dt>Nom</dt><dd><?= h((string) $o['last_name'] !== '' ? (string) $o['last_name'] : '—') ?></dd>
            <dt>Téléphone</dt><dd><a href="tel:<?= h(preg_replace('/\s+/', '', (string) $o['phone'])) ?>"><?= h((string) $o['phone']) ?></a></dd>
            <dt>Adresse</dt><dd><?= h((string) $o['address_line']) ?></dd>
            <dt>Code postal</dt><dd><?= h((string) $o['zip'] !== '' ? (string) $o['zip'] : '—') ?></dd>
            <dt>Ville</dt><dd><?= h((string) $o['city'] !== '' ? (string) $o['city'] : '—') ?></dd>
            <dt>Créneau livraison</dt><dd><?= h((string) $o['delivery_time'] !== '' ? (string) $o['delivery_time'] : '—') ?></dd>
            <dt>Paiement</dt><dd><?= h($pay) ?></dd>
            <dt>Note client</dt><dd><?= h((string) ($o['note'] ?? '') !== '' ? (string) $o['note'] : '—') ?></dd>
            <dt>Total</dt><dd><strong><?= h(number_format((float) $o['total_eur'], 2, ',', ' ')) ?> €</strong></dd>
            <dt>État</dt><dd><?= $isValidated ? '<span class="status-pill status-done">Validée</span> le ' . h($whenValidated) : '<span class="status-pill status-pending">En attente de validation</span>' ?></dd>
          </dl>
          <?php if ($items !== []): ?>
          <table class="order-lines">
            <thead>
              <tr><th>Article</th><th class="num">Qté</th><th class="num">Prix u.</th><th class="num">Sous-total</th></tr>
            </thead>
            <tbody>
              <?php foreach ($items as $it):
                  $q = (int) $it['quantity'];
                  $up = (float) $it['unit_price_eur'];
                  $sub = $q * $up;
                  $bl = isset($it['box_label']) && $it['box_label'] !== null && (string) $it['box_label'] !== ''
                      ? ' — ' . (string) $it['box_label']
                      : '';
                  ?>
              <tr>
                <td><?= h((string) $it['product_label']) ?><?= h($bl) ?></td>
                <td class="num"><?= (int) $q ?></td>
                <td class="num"><?= h(number_format($up, 2, ',', ' ')) ?> €</td>
                <td class="num"><?= h(number_format($sub, 2, ',', ' ')) ?> €</td>
              </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
          <?php else: ?>
            <p class="muted" style="margin-top:12px">Aucune ligne d’article (données anciennes ou anomalie).</p>
          <?php endif; ?>
          <?php if (!$isValidated && $ordersHasValidatedAt): ?>
          <div class="order-actions">
            <form method="post" action="admin.php#order-<?= (int) $oid ?>">
              <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
              <input type="hidden" name="order_id" value="<?= (int) $oid ?>">
              <button type="submit" name="validate_order" value="1" class="primary btn-small">✓ Commande validée (livrée / traitée)</button>
            </form>
            <p class="muted" style="margin-top:8px;font-size:.82rem">Une fois la livraison ou le retrait effectué, clique pour archiver l’état « validée ».</p>
          </div>
          <?php endif; ?>
        </div>
      </details>
      <?php endforeach; ?>
      </div>
      <?php endforeach; ?>
    <?php endif; ?>
  </div>
</div>
<?php elseif ($adminTab === 'livreur'): ?>
<div class="wrap stack">
  <div class="card">
    <div class="topbar">
      <div>
        <div class="badge">🚚 Tournée livreur</div>
        <p class="helper">Commandes du jour avec <strong>adresse</strong>, <strong>téléphone</strong> et lien <strong>Waze</strong> (navigation). Par défaut : commandes <strong>non validées</strong> (à livrer). Regroupement par <strong>date de commande</strong> (Europe/Paris).</p>
      </div>
    </div>

    <form class="livreur-toolbar" method="get" action="admin.php">
      <input type="hidden" name="tab" value="livreur">
      <label for="livreur-jour">Jour</label>
      <input type="date" id="livreur-jour" name="jour" value="<?= h($livreurDay) ?>">
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
        <input type="checkbox" name="fait" value="1" <?= $livreurShowDone ? 'checked' : '' ?>>
        Afficher aussi les livrées (validées)
      </label>
      <button type="submit" class="primary btn-small">Voir</button>
      <div class="day-nav">
        <a class="btn-link secondary btn-small" href="admin.php?tab=livreur&amp;jour=<?= h($livreurPrevDay) ?><?= $livreurShowDone ? '&amp;fait=1' : '' ?>">← Jour préc.</a>
        <a class="btn-link secondary btn-small" href="admin.php?tab=livreur&amp;jour=<?= h((new DateTimeImmutable('now', $adminTzParis))->format('Y-m-d')) ?><?= $livreurShowDone ? '&amp;fait=1' : '' ?>">Aujourd’hui</a>
        <a class="btn-link secondary btn-small" href="admin.php?tab=livreur&amp;jour=<?= h($livreurNextDay) ?><?= $livreurShowDone ? '&amp;fait=1' : '' ?>">Jour suiv. →</a>
        <button type="button" class="secondary btn-small" onclick="window.print()">🖨 Imprimer</button>
      </div>
    </form>

    <p class="order-period-ca" style="margin-top:0">
      <strong><?= h(tiramii_admin_day_heading($livreurDay)) ?></strong>
      — <?= (int) count($livreurOrders) ?> livraison<?= count($livreurOrders) > 1 ? 's' : '' ?>
      <?php if (!$livreurShowDone): ?>
        <span class="muted">(hors commandes déjà validées)</span>
      <?php endif; ?>
    </p>

    <?php if ($livreurOrders === []): ?>
      <p class="livreur-empty">Aucune commande à livrer pour ce jour<?= $livreurShowDone ? '' : ' (ou tout est déjà validé — cochez « Afficher aussi les livrées »)' ?>.</p>
    <?php else: ?>
      <?php foreach ($livreurOrders as $lo):
          $loid = (int) $lo['id'];
          $items = $livreurOrderItems[$loid] ?? [];
          $fullName = tiramii_admin_order_full_name($lo);
          $fullAddr = tiramii_admin_order_full_address($lo);
          $wazeUrl = tiramii_admin_order_waze_url($lo);
          $phone = preg_replace('/\s+/', '', (string) ($lo['phone'] ?? ''));
          $validatedRaw = $lo['validated_at'] ?? null;
          $isDone = $validatedRaw !== null && $validatedRaw !== '' && (string) $validatedRaw !== '0000-00-00 00:00:00';
          $isProOrd = isset($lo['pro_account_id']) && (int) $lo['pro_account_id'] > 0;
          $when = '—';
          if ((string) ($lo['created_at'] ?? '') !== '') {
              $ts = strtotime((string) $lo['created_at']);
              if ($ts !== false) {
                  $when = (new DateTimeImmutable('@' . $ts))->setTimezone($adminTzParis)->format('H:i');
              }
          }
          $creneau = trim((string) ($lo['delivery_time'] ?? ''));
          $note = trim((string) ($lo['note'] ?? ''));
          ?>
      <article class="livreur-card<?= $isDone ? ' is-done' : '' ?>" id="livreur-<?= $loid ?>">
        <div class="livreur-card-head">
          <h3>#<?= $loid ?> — <?= h($fullName) ?></h3>
          <?php if ($isProOrd): ?>
            <span class="status-pill" style="background:#1a237e;color:#fff">PRO</span>
          <?php endif; ?>
          <?php if ($isDone): ?>
            <span class="status-pill status-done">Validée</span>
          <?php else: ?>
            <span class="status-pill status-pending">À livrer</span>
          <?php endif; ?>
          <span class="livreur-card-meta">Commande <?= h($when) ?></span>
          <?php if ($creneau !== ''): ?>
            <span class="livreur-card-meta">· <?= h($creneau) ?></span>
          <?php endif; ?>
          <span class="livreur-card-meta">· <?= h(number_format((float) $lo['total_eur'], 2, ',', ' ')) ?> €</span>
        </div>
        <p class="livreur-address"><?= h($fullAddr !== '' ? $fullAddr : '— adresse manquante —') ?></p>
        <div class="livreur-actions">
          <?php if ($phone !== ''): ?>
          <a class="tel" href="tel:<?= h($phone) ?>">📞 Appeler</a>
          <?php endif; ?>
          <?php if ($wazeUrl !== ''): ?>
          <a class="waze" href="<?= h($wazeUrl) ?>" target="_blank" rel="noopener noreferrer">🚗 Waze</a>
          <?php endif; ?>
          <a class="btn-link secondary btn-small" href="admin.php#order-<?= $loid ?>">Détail admin</a>
        </div>
        <p class="livreur-items"><strong>Articles :</strong> <?= h(tiramii_admin_order_items_summary($items)) ?></p>
        <?php if ($note !== ''): ?>
        <p class="livreur-note"><strong>Note client :</strong> <?= h($note) ?></p>
        <?php endif; ?>
        <?php if (!$isDone && tiramii_admin_orders_has_validated_at($pdo)): ?>
        <div class="order-actions">
          <form method="post" action="admin.php?tab=livreur&amp;jour=<?= h($livreurDay) ?><?= $livreurShowDone ? '&amp;fait=1' : '' ?>#livreur-<?= $loid ?>">
            <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
            <input type="hidden" name="return_tab" value="livreur">
            <input type="hidden" name="return_jour" value="<?= h($livreurDay) ?>">
            <?php if ($livreurShowDone): ?><input type="hidden" name="return_fait" value="1"><?php endif; ?>
            <input type="hidden" name="order_id" value="<?= $loid ?>">
            <button type="submit" name="validate_order" value="1" class="primary btn-small">✓ Livrée / validée</button>
          </form>
        </div>
        <?php endif; ?>
      </article>
      <?php endforeach; ?>
    <?php endif; ?>
  </div>
</div>
<?php elseif ($adminTab === 'stats'): ?>
<?php
$boxIds = ['box1', 'box_supreme'];
$maxAll = 0;
foreach ($statsFlavorsAll as $r) {
    $maxAll = max($maxAll, (int) $r['qty_sum']);
}
$max90 = 0;
foreach ($statsFlavors90d as $r) {
    $max90 = max($max90, (int) $r['qty_sum']);
}
?>
<div class="wrap stack">
  <div class="card">
    <div class="topbar">
      <div>
        <div class="badge">📊 Stats (particuliers)</div>
        <p class="helper">Uniquement les ventes passées sur le <strong>site particuliers</strong> (commandes en base). Les ventes <strong>Pro</strong> (onglet Pro) ne sont <strong>pas</strong> comptées ici. Classement à partir des lignes <code>order_items</code> — mise à jour à chaque nouvelle commande site. <span class="stats-pill">Saveur</span> = barquette ; <span class="stats-pill box">Box</span> = box plusieurs parfums.</p>
      </div>
    </div>
    <p class="muted" style="margin-bottom:14px"><?= (int) $statsOrdersTotal ?> commande<?= $statsOrdersTotal !== 1 ? 's' : '' ?> particuliers en base — fenêtre « 90 jours » selon la date de commande (serveur MySQL).</p>

    <h3 style="font-size:1rem;margin:22px 0 8px;font-family:'Playfair Display',serif;color:var(--vk)">Tout historique</h3>
    <?php if ($statsFlavorsAll === []): ?>
      <p class="muted">Aucune ligne de commande pour l’instant.</p>
    <?php else: ?>
      <table class="stats-table">
        <thead>
          <tr><th class="rank">#</th><th>Article</th><th class="num">Unités vendues</th><th class="num">Commandes</th><th class="stat-bar-cell">Part</th></tr>
        </thead>
        <tbody>
          <?php
          $rank = 0;
          foreach ($statsFlavorsAll as $r):
              $rank++;
              $pid = (string) $r['product_id'];
              $isBox = in_array($pid, $boxIds, true);
              $qty = (int) $r['qty_sum'];
              $pct = $maxAll > 0 ? round($qty / $maxAll * 100, 1) : 0;
              ?>
          <tr>
            <td class="rank"><?= (int) $rank ?></td>
            <td>
              <span class="stats-pill<?= $isBox ? ' box' : '' ?>"><?= $isBox ? 'Box' : 'Saveur' ?></span>
              <?= h((string) $r['product_label']) ?>
              <span class="muted" style="font-size:.78rem">(<?= h($pid) ?>)</span>
            </td>
            <td class="num"><strong><?= (int) $qty ?></strong></td>
            <td class="num"><?= (int) $r['orders_count'] ?></td>
            <td class="stat-bar-cell">
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:<?= h((string) $pct) ?>%"></div></div>
            </td>
          </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    <?php endif; ?>

    <h3 style="font-size:1rem;margin:28px 0 8px;font-family:'Playfair Display',serif;color:var(--vk)">90 derniers jours</h3>
    <?php if ($statsFlavors90d === []): ?>
      <p class="muted">Aucune vente sur cette période.</p>
    <?php else: ?>
      <table class="stats-table">
        <thead>
          <tr><th class="rank">#</th><th>Article</th><th class="num">Unités</th><th class="num">Commandes</th><th class="stat-bar-cell">Part</th></tr>
        </thead>
        <tbody>
          <?php
          $rank90 = 0;
          foreach ($statsFlavors90d as $r):
              $rank90++;
              $pid = (string) $r['product_id'];
              $isBox = in_array($pid, $boxIds, true);
              $qty = (int) $r['qty_sum'];
              $pct = $max90 > 0 ? round($qty / $max90 * 100, 1) : 0;
              ?>
          <tr>
            <td class="rank"><?= (int) $rank90 ?></td>
            <td>
              <span class="stats-pill<?= $isBox ? ' box' : '' ?>"><?= $isBox ? 'Box' : 'Saveur' ?></span>
              <?= h((string) $r['product_label']) ?>
              <span class="muted" style="font-size:.78rem">(<?= h($pid) ?>)</span>
            </td>
            <td class="num"><strong><?= (int) $qty ?></strong></td>
            <td class="num"><?= (int) $r['orders_count'] ?></td>
            <td class="stat-bar-cell">
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:<?= h((string) $pct) ?>%"></div></div>
            </td>
          </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    <?php endif; ?>
  </div>
</div>
<?php elseif ($adminTab === 'pro'):
$proTabAction = tiramii_pro_admin_tab_url($proClientFilter);
$proInvoiceFilterOptions = $proInvoiceClientNames;

if ($loggedIn && isset($_GET['export_pro_clients_json'])) {
    require_once __DIR__ . '/includes/pro_client_config.php';
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="pro-clients.json"');
    $excelClients = tiramii_pro_clients_for_excel($pdo, 2);
    if ($excelClients === []) {
        $excelClients = tiramii_pro_clients_for_excel_from_json();
    }
    echo json_encode(
        [
            'generatedAt' => (new DateTimeImmutable('now', $adminTzParis))->format('c'),
            'source' => 'admin Pro — Casa Dessert',
            'clients' => $excelClients,
        ],
        JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE
    );
    exit;
}
if ($proClientFilter !== '' && !in_array($proClientFilter, $proInvoiceFilterOptions, true)) {
    $proInvoiceFilterOptions[] = $proClientFilter;
    sort($proInvoiceFilterOptions, SORT_STRING);
}
$todayPro = (new DateTimeImmutable('now', $adminTzParis))->format('Y-m-d');
$proCaGrid = tiramii_pro_ca_year_grid($proCaYearRows);
$proClientSuggestions = tiramii_pro_client_suggestions($proInvoiceClientNames);
$proCaMonthsWithData = count(array_filter($proCaGrid['monthTotals'], static fn (float $v): bool => $v > 0));
$proCaMonthlyAverage = $proCaMonthsWithData > 0 ? $proCaGrid['total'] / $proCaMonthsWithData : 0.0;
$proCaActiveClients = count(array_filter($proCaGrid['clientTotals'], static fn (float $v): bool => $v > 0));
$proCaObjectifPct = min(100, (int) round($proCaActiveClients / TIRAMII_PRO_OBJECTIF_RESTAURANTS * 100));
$proCaMonthLabels = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
$proCaYearUrl = static fn (int $y): string => $proTabAction . '&ca_annee=' . $y . '#ca-annee';
$proEuro = static fn (float $v): string => number_format($v, 0, ',', ' ') . ' €';
$proNowMonthIndex = (int) (new DateTimeImmutable('now', $adminTzParis))->format('n') - 1;
if ($proCaYear < $proCaCurrentYear) {
    $proCaRefMonth = 11;
} elseif ($proCaYear === $proCaCurrentYear) {
    $proCaRefMonth = $proNowMonthIndex - 1;
} else {
    $proCaRefMonth = -1;
}
$proCaAlerts = tiramii_pro_ca_alerts($proCaGrid['clients'], $proCaRefMonth);
$proCaRefTotal = $proCaRefMonth >= 0 ? $proCaGrid['monthTotals'][$proCaRefMonth] : 0.0;
$proCaPrevTotal = $proCaRefMonth >= 1 ? $proCaGrid['monthTotals'][$proCaRefMonth - 1] : 0.0;
$proCaRefChange = $proCaPrevTotal > 0 ? ($proCaRefTotal - $proCaPrevTotal) / $proCaPrevTotal * 100 : null;
$proCaChartMax = max(1.0, ...$proCaGrid['monthTotals']);
$proBulkDefaultMonth = $proCaYear === $proCaCurrentYear ? $proNowMonthIndex : 11;
$proBulkClients = tiramii_pro_client_suggestions(array_keys($proCaGrid['clients']));
?>
<div class="wrap stack">
  <?php if ($proInvoiceClientNames !== []): ?>
  <div class="card" style="padding:16px 22px">
    <p class="helper" style="margin:0">
      <strong>Clients pro enregistrés</strong> (CA, factures, comptes) :
      <?= h(implode(' · ', $proInvoiceClientNames)) ?>.
      <a href="admin.php?tab=pro&amp;export_pro_clients_json=1">Exporter pour le tableur Excel</a>
    </p>
  </div>
  <?php endif; ?>
  <div class="card">
    <div class="topbar">
      <div>
        <div class="badge">📩 Demandes de devis (site)</div>
        <p class="helper">Demandes depuis <a href="devis.php" target="_blank" rel="noopener">devis.php</a> : le client décrit son projet, vous le recontactez pour établir le devis.</p>
      </div>
    </div>
    <?php if ($proQuoteRequests === []): ?>
      <p class="muted">Aucune demande pour l’instant.</p>
    <?php else: ?>
      <table class="pro-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Date</th>
            <th>Établissement</th>
            <th>Contact</th>
            <th>Coordonnées</th>
            <th class="num">Estim. HT</th>
            <th>Détail</th>
          </tr>
        </thead>
        <tbody>
          <?php foreach ($proQuoteRequests as $qr): ?>
          <tr>
            <td><?= (int) $qr['id'] ?></td>
            <td><?= h((string) $qr['created_at']) ?></td>
            <td><?= h((string) $qr['company_name']) ?></td>
            <td><?= h((string) $qr['contact_name']) ?></td>
            <td class="muted" style="font-size:.82rem">
              <a href="mailto:<?= h((string) $qr['email']) ?>"><?= h((string) $qr['email']) ?></a><br>
              <?= h((string) $qr['phone']) ?>
            </td>
            <td class="num">
              <?= h(number_format((float) $qr['estimated_total_eur'], 2, ',', ' ')) ?> €
              <?php if ((int) $qr['has_sur_devis'] === 1): ?>
                <span class="muted" style="font-size:.72rem;display:block">+ sur devis</span>
              <?php endif; ?>
            </td>
            <td>
              <?php
                $linesDecoded = json_decode((string) $qr['lines_json'], true);
                $msgQ = trim((string) ($qr['message'] ?? ''));
              ?>
              <details>
                <summary style="cursor:pointer;color:var(--vd);font-weight:600">Voir</summary>
                <?php if (is_array($linesDecoded) && $linesDecoded !== []): ?>
                  <ul style="margin:.5rem 0 0 1rem;font-size:.82rem">
                    <?php foreach ($linesDecoded as $ln): ?>
                      <li>
                        <?= h((string) ($ln['name'] ?? '')) ?> · <?= (int) ($ln['qty'] ?? 0) ?> u.
                        <?php
                          $pt = $ln['line_total_eur'] ?? null;
                          if ($pt !== null && (float) $pt > 0) {
                              echo ' → ' . h(number_format((float) $pt, 2, ',', ' ')) . ' €';
                          } else {
                              echo ' <em>(sur devis)</em>';
                          }
                        ?>
                      </li>
                    <?php endforeach; ?>
                  </ul>
                <?php endif; ?>
                <?php if ($msgQ !== ''): ?>
                  <p style="margin-top:.5rem;font-size:.82rem"><strong>Message :</strong> <?= h($msgQ) ?></p>
                <?php endif; ?>
              </details>
            </td>
          </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    <?php endif; ?>
  </div>
  <div class="card">
    <div class="topbar">
      <div>
        <div class="badge">📊 CA par restaurant (pro)</div>
        <p class="helper">Saisie manuelle pour tes ventes B2B (hors commandes du site particuliers). Utilise la date du CA ou de fin de période. La synthèse regroupe par mois calendaire (Europe/Paris).</p>
      </div>
      <a class="btn-link secondary" href="admin.php?export_pro_ca_csv=1">Exporter CSV</a>
    </div>
    <h3 style="font-size:1rem;margin:18px 0 10px;font-family:'Playfair Display',serif;color:var(--vk)">Nouvelle ligne</h3>
    <form method="post" action="<?= h($proTabAction) ?>">
      <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
      <input type="hidden" name="pro_client" value="<?= h($proClientFilter) ?>">
      <div class="form-row-pro">
        <div class="form-group-pro">
          <label for="pro_restaurant">Restaurant / client pro</label>
          <input type="text" name="pro_restaurant" id="pro_restaurant" required maxlength="255" list="pro-client-names" autocomplete="off" placeholder="Choisir un client ou taper un nouveau nom">
          <datalist id="pro-client-names">
            <?php foreach ($proClientSuggestions as $sugg): ?>
            <option value="<?= h($sugg) ?>"></option>
            <?php endforeach; ?>
          </datalist>
        </div>
        <div class="form-group-pro">
          <label for="pro_amount">Montant TTC (€)</label>
          <input type="text" name="pro_amount" id="pro_amount" required inputmode="decimal" placeholder="Ex. 240,50">
        </div>
      </div>
      <div class="form-row-pro">
        <div class="form-group-pro">
          <label for="pro_ca_date">Date du CA</label>
          <input type="date" name="pro_ca_date" id="pro_ca_date" required value="<?= h($todayPro) ?>">
        </div>
        <div class="form-group-pro">
          <label for="pro_note">Note (optionnel)</label>
          <input type="text" name="pro_note" id="pro_note" maxlength="500" placeholder="Facture n°, règlement…">
        </div>
      </div>
      <div class="actions" style="margin-top:8px">
        <button type="submit" name="add_pro_ca" value="1" class="primary">➕ Enregistrer le CA</button>
      </div>
    </form>

    <div class="topbar" id="ca-annee" style="margin-top:28px">
      <h3 style="font-size:1rem;margin:0;font-family:'Playfair Display',serif;color:var(--vk)">CA par client — <?= (int) $proCaYear ?></h3>
      <div class="ca-year-nav">
        <a class="btn-link secondary btn-small" href="<?= h($proCaYearUrl($proCaYear - 1)) ?>">← <?= (int) $proCaYear - 1 ?></a>
        <?php if ($proCaYear < $proCaCurrentYear + 1): ?>
        <a class="btn-link secondary btn-small" href="<?= h($proCaYearUrl($proCaYear + 1)) ?>"><?= (int) $proCaYear + 1 ?> →</a>
        <?php endif; ?>
      </div>
    </div>

    <div class="ca-kpis">
      <div class="ca-kpi">
        <div class="lbl">CA pro <?= (int) $proCaYear ?></div>
        <div class="val"><?= h($proEuro($proCaGrid['total'])) ?></div>
        <div class="sub"><?= (int) $proCaMonthsWithData ?> mois saisi<?= $proCaMonthsWithData > 1 ? 's' : '' ?></div>
      </div>
      <div class="ca-kpi">
        <div class="lbl">CA moyen par mois</div>
        <div class="val"><?= h($proEuro($proCaMonthlyAverage)) ?></div>
        <div class="sub">sur les mois saisis</div>
      </div>
      <?php if ($proCaRefMonth >= 0): ?>
      <div class="ca-kpi<?= $proCaRefChange !== null && $proCaRefChange < 0 ? ' warn' : '' ?>">
        <div class="lbl">Dernier mois complet (<?= h($proCaMonthLabels[$proCaRefMonth]) ?>)</div>
        <div class="val"><?= h($proEuro($proCaRefTotal)) ?></div>
        <div class="sub">
          <?php if ($proCaRefChange === null): ?>
            pas de comparaison possible
          <?php else: ?>
            <span class="<?= $proCaRefChange < 0 ? 'ca-down' : 'ca-up' ?>"><?= $proCaRefChange < 0 ? '▼' : '▲' ?> <?= h(number_format(abs($proCaRefChange), 0, ',', ' ')) ?> %</span>
            vs <?= h($proCaMonthLabels[$proCaRefMonth - 1]) ?>
          <?php endif; ?>
        </div>
      </div>
      <?php endif; ?>
      <div class="ca-kpi<?= $proCaGrid['chickenSpotShare'] > 50 ? ' warn' : '' ?>">
        <div class="lbl">Part Chicken Spot</div>
        <div class="val"><?= h(number_format($proCaGrid['chickenSpotShare'], 0, ',', ' ')) ?> %</div>
        <div class="sub"><?= $proCaGrid['chickenSpotShare'] > 50 ? 'Risque : plus de la moitié du CA' : 'du CA pro' ?></div>
      </div>
      <div class="ca-kpi">
        <div class="lbl">Objectif <?= TIRAMII_PRO_OBJECTIF_RESTAURANTS ?> restaurants</div>
        <div class="val"><?= (int) $proCaActiveClients ?> / <?= TIRAMII_PRO_OBJECTIF_RESTAURANTS ?></div>
        <div class="ca-progress"><span style="width:<?= (int) $proCaObjectifPct ?>%"></span></div>
        <div class="sub">clients avec du CA en <?= (int) $proCaYear ?></div>
      </div>
    </div>

    <?php if ($proCaGrid['total'] > 0): ?>
    <div class="ca-chart" aria-label="CA pro par mois">
      <?php foreach ($proCaGrid['monthTotals'] as $mi => $v): ?>
      <div class="ca-bar<?= $mi === $proCaRefMonth ? ' ref' : '' ?>" title="<?= h($proCaMonthLabels[$mi] . ' : ' . $proEuro($v)) ?>">
        <span class="amt"><?= $v > 0 ? h(number_format($v / 1000, 1, ',', ' ')) . ' k' : '' ?></span>
        <span class="bar" style="height:<?= (int) round($v / $proCaChartMax * 100) ?>%"></span>
        <span class="m"><?= h($proCaMonthLabels[$mi]) ?></span>
      </div>
      <?php endforeach; ?>
    </div>
    <?php endif; ?>

    <?php if ($proCaAlerts !== []): ?>
    <div class="ca-alerts">
      <strong>À relancer — <?= h($proCaMonthLabels[$proCaRefMonth]) ?> comparé à <?= h($proCaMonthLabels[$proCaRefMonth - 1]) ?></strong>
      <ul>
        <?php foreach ($proCaAlerts as $al): ?>
        <li>
          <span class="status-pill <?= $al['type'] === 'absent' ? 'ca-pill-absent' : 'ca-pill-baisse' ?>"><?= $al['type'] === 'absent' ? 'Aucune commande' : 'En baisse' ?></span>
          <strong><?= h($al['name']) ?></strong> :
          <?= h($proEuro($al['before'])) ?> → <?= h($proEuro($al['after'])) ?>
          (<?= h(number_format($al['change'], 0, ',', ' ')) ?> %)
        </li>
        <?php endforeach; ?>
      </ul>
    </div>
    <?php endif; ?>

    <details class="ca-bulk"<?= $proCaGrid['clients'] === [] ? ' open' : '' ?>>
      <summary>⚡ Saisie rapide : tout un mois en une fois</summary>
      <form method="post" action="<?= h($proTabAction) ?>">
        <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
        <div class="form-group-pro" style="max-width:260px">
          <label for="pro_bulk_month">Mois</label>
          <select name="pro_bulk_month" id="pro_bulk_month">
            <?php foreach ($proCaMonthLabels as $mi => $lbl): ?>
            <option value="<?= h(sprintf('%04d-%02d', $proCaYear, $mi + 1)) ?>" data-mi="<?= (int) $mi ?>"<?= $mi === $proBulkDefaultMonth ? ' selected' : '' ?>><?= h($lbl . ' ' . $proCaYear) ?></option>
            <?php endforeach; ?>
          </select>
        </div>
        <div class="ca-bulk-grid">
          <?php foreach ($proBulkClients as $bi => $bc):
              $already = $proCaGrid['clients'][$bc] ?? array_fill(0, 12, 0.0);
              ?>
          <label class="ca-bulk-row">
            <span><?= h($bc) ?></span>
            <input type="hidden" name="pro_bulk_name[<?= (int) $bi ?>]" value="<?= h($bc) ?>">
            <input type="text" name="pro_bulk_amount[<?= (int) $bi ?>]" inputmode="decimal" placeholder="€">
            <small class="ca-already" data-months="<?= h(json_encode(array_map(static fn (float $v): float => round($v, 2), $already))) ?>"></small>
          </label>
          <?php endforeach; ?>
        </div>
        <p class="helper">Laissez vide les clients sans CA ce mois-là. Les montants s’ajoutent à ceux déjà saisis (indiqués en gris).</p>
        <div class="actions"><button type="submit" name="add_pro_ca_bulk" value="1" class="primary">⚡ Enregistrer le mois</button></div>
      </form>
    </details>
    <script>
    (function () {
      var sel = document.getElementById('pro_bulk_month');
      if (!sel) return;
      function refresh() {
        var mi = +sel.options[sel.selectedIndex].getAttribute('data-mi');
        document.querySelectorAll('.ca-already').forEach(function (el) {
          var v = JSON.parse(el.getAttribute('data-months') || '[]')[mi] || 0;
          el.textContent = v > 0 ? 'déjà : ' + Math.round(v).toLocaleString('fr-FR') + ' €' : '';
        });
      }
      sel.addEventListener('change', refresh);
      refresh();
    })();
    </script>

    <?php if ($proCaGrid['clients'] === []): ?>
      <p class="muted">Aucun CA pro saisi pour <?= (int) $proCaYear ?>. Utilisez la saisie rapide ou le formulaire ci-dessus.</p>
    <?php else: ?>
      <div class="ca-grid-wrap">
        <table class="pro-table ca-grid">
          <thead>
            <tr>
              <th class="client">Client</th>
              <?php foreach ($proCaMonthLabels as $lbl): ?><th class="num"><?= h($lbl) ?></th><?php endforeach; ?>
              <th class="num">Total</th>
              <th class="num">Part</th>
            </tr>
          </thead>
          <tbody>
            <?php foreach ($proCaGrid['clients'] as $clientName => $months):
                $clientTotal = $proCaGrid['clientTotals'][$clientName] ?? 0.0;
                $best = max($months);
                ?>
            <tr>
              <td class="client"><?= h((string) $clientName) ?></td>
              <?php foreach ($months as $v): ?>
              <td class="num<?= $v <= 0 ? ' zero' : ($v === $best ? ' best' : '') ?>"><?= $v > 0 ? h(number_format($v, 0, ',', ' ')) : '—' ?></td>
              <?php endforeach; ?>
              <td class="num"><strong><?= h($proEuro($clientTotal)) ?></strong></td>
              <td class="num"><?= $proCaGrid['total'] > 0 ? h(number_format($clientTotal / $proCaGrid['total'] * 100, 0, ',', ' ')) . ' %' : '—' ?></td>
            </tr>
            <?php endforeach; ?>
          </tbody>
          <tfoot>
            <tr>
              <td class="client">Total</td>
              <?php foreach ($proCaGrid['monthTotals'] as $v): ?>
              <td class="num"><?= $v > 0 ? h(number_format($v, 0, ',', ' ')) : '—' ?></td>
              <?php endforeach; ?>
              <td class="num"><?= h($proEuro($proCaGrid['total'])) ?></td>
              <td class="num">100 %</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p class="helper" style="margin-top:8px">Montants TTC en euros. En vert : le meilleur mois de chaque client. « — » : aucun CA saisi ce mois-là.</p>
    <?php endif; ?>

    <h3 style="font-size:1rem;margin:28px 0 10px;font-family:'Playfair Display',serif;color:var(--vk)">Dernières saisies</h3>
    <?php if ($proCaEntries === []): ?>
      <p class="muted">Aucune entrée.</p>
    <?php else: ?>
      <table class="pro-table">
        <thead><tr><th>Date</th><th>Restaurant</th><th class="num">Montant</th><th>Note</th><th></th></tr></thead>
        <tbody>
          <?php foreach ($proCaEntries as $e): ?>
          <tr>
            <td><?= h((string) $e['ca_date']) ?></td>
            <td><?= h((string) $e['restaurant_name']) ?></td>
            <td class="num"><?= h(number_format((float) $e['amount_eur'], 2, ',', ' ')) ?> €</td>
            <td class="muted" style="font-size:.82rem"><?= h((string) $e['note'] !== '' ? (string) $e['note'] : '—') ?></td>
            <td class="num">
              <form method="post" action="<?= h($proTabAction) ?>" style="display:inline" onsubmit="return confirm('Supprimer cette ligne ?');">
                <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                <input type="hidden" name="pro_client" value="<?= h($proClientFilter) ?>">
                <input type="hidden" name="pro_ca_id" value="<?= (int) $e['id'] ?>">
                <button type="submit" name="delete_pro_ca" value="1" class="secondary btn-small" style="padding:6px 12px">Supprimer</button>
              </form>
            </td>
          </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    <?php endif; ?>
  </div>

  <div class="card">
    <div class="topbar">
      <div>
        <div class="badge">📎 Factures pro (PDF)</div>
        <p class="helper">Dépôt de factures émises ou reçues (PDF uniquement, 10 Mo max). Les fichiers ne sont pas publics sur le site. Chaque PDF est rattaché à un client pour retrouver les factures par établissement.</p>
      </div>
    </div>
    <datalist id="tiramii-pro-clients-datalist">
      <?php foreach ($proInvoiceClientNames as $nm): ?>
      <option value="<?= h($nm) ?>">
      <?php endforeach; ?>
    </datalist>
    <form method="post" action="<?= h($proTabAction) ?>" enctype="multipart/form-data">
      <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
      <input type="hidden" name="pro_client" value="<?= h($proClientFilter) ?>">
      <div class="form-row-pro">
        <div class="form-group-pro">
          <label for="invoice_restaurant">Restaurant / client pro</label>
          <input type="text" name="invoice_restaurant" id="invoice_restaurant" required maxlength="255" list="tiramii-pro-clients-datalist" placeholder="Ex. Bistrot du Coin (identique au CA si possible)">
        </div>
        <div class="form-group-pro">
          <label for="invoice_pdf">Fichier PDF</label>
          <input type="file" name="invoice_pdf" id="invoice_pdf" accept="application/pdf,.pdf" required>
        </div>
      </div>
      <div class="form-group-pro">
        <label for="invoice_note">Note (optionnel)</label>
        <input type="text" name="invoice_note" id="invoice_note" maxlength="500" placeholder="N° facture, mois, règlement…">
      </div>
      <div class="actions">
        <button type="submit" name="upload_pro_invoice" value="1" class="primary">📤 Envoyer la facture</button>
      </div>
    </form>

    <h3 style="font-size:1rem;margin:28px 0 10px;font-family:'Playfair Display',serif;color:var(--vk)">Factures enregistrées</h3>
    <form method="get" action="admin.php" class="form-group-pro" style="margin-bottom:14px;max-width:420px">
      <input type="hidden" name="tab" value="pro">
      <label for="pro_client_invoice_filter">Filtrer par client</label>
      <select name="pro_client" id="pro_client_invoice_filter" onchange="this.form.submit()">
        <option value="">Tous les clients</option>
        <?php foreach ($proInvoiceFilterOptions as $nm): ?>
        <option value="<?= h($nm) ?>"<?= $nm === $proClientFilter ? ' selected' : '' ?>><?= h($nm) ?></option>
        <?php endforeach; ?>
      </select>
      <noscript><div class="actions" style="margin-top:8px"><button type="submit" class="secondary">Appliquer</button></div></noscript>
    </form>
    <?php if ($proInvoices === []): ?>
      <p class="muted"><?= $proClientFilter !== '' ? 'Aucune facture pour ce client.' : 'Aucune facture.' ?></p>
    <?php else: ?>
      <table class="pro-table">
        <thead><tr><th>Dépôt</th><th>Client</th><th>Fichier</th><th class="num">Taille</th><th>Note</th><th></th></tr></thead>
        <tbody>
          <?php foreach ($proInvoices as $inv): ?>
          <tr>
            <td><?= h((string) $inv['uploaded_at']) ?></td>
            <td><?php $rc = trim((string) ($inv['restaurant_name'] ?? '')); echo h($rc !== '' ? $rc : '—'); ?></td>
            <td><a href="admin.php?download_pro_invoice=<?= (int) $inv['id'] ?>"><?= h((string) $inv['original_name']) ?></a></td>
            <td class="num"><?php
              $sz = (int) $inv['size_bytes'];
              echo h($sz >= 1048576 ? number_format($sz / 1048576, 1, ',', ' ') . ' Mo' : ($sz >= 1024 ? (string) (int) round($sz / 1024) . ' Ko' : (string) $sz . ' o'));
              ?></td>
            <td class="muted" style="font-size:.82rem"><?= h((string) $inv['note'] !== '' ? (string) $inv['note'] : '—') ?></td>
            <td class="num">
              <form method="post" action="<?= h($proTabAction) ?>" style="display:inline" onsubmit="return confirm('Supprimer cette facture ?');">
                <input type="hidden" name="csrf_token" value="<?= h($csrf) ?>">
                <input type="hidden" name="pro_client" value="<?= h($proClientFilter) ?>">
                <input type="hidden" name="pro_invoice_id" value="<?= (int) $inv['id'] ?>">
                <button type="submit" name="delete_pro_invoice" value="1" class="secondary btn-small" style="padding:6px 12px">Supprimer</button>
              </form>
            </td>
          </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    <?php endif; ?>
  </div>
</div>
<?php endif; ?>
<?php endif; ?>
</body>
</html>
