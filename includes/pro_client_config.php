<?php
/**
 * Clients pro (noms alignés admin → Pro : CA, factures, comptes).
 */
declare(strict_types=1);

const TIRAMII_PRO_KNOWN_CLIENTS = [
    'Chicken Spot Alfortville',
    'Chicken Spot Fresnes',
    'Chicken Spot Ivry-sur-Seine',
    'Chicken Spot Paris 15e',
    'Chicken Spot Villejuif',
    "L'épicerie",
    'My French factory',
    'My french Cantine',
    'Snack Mania',
];

const TIRAMII_PRO_OBJECTIF_RESTAURANTS = 50;

/**
 * Noms proposés dans la saisie du CA : clients connus + noms déjà en base.
 *
 * @param list<string> $dbNames
 * @return list<string>
 */
function tiramii_pro_client_suggestions(array $dbNames): array
{
    $set = [];
    foreach (array_merge(TIRAMII_PRO_KNOWN_CLIENTS, $dbNames) as $n) {
        $n = trim((string) $n);
        if ($n !== '') {
            $set[mb_strtolower($n)] ??= $n;
        }
    }
    $names = array_values($set);
    sort($names, SORT_STRING | SORT_FLAG_CASE);

    return $names;
}

/**
 * Tableau annuel clients × mois à partir des lignes SQL (restaurant_name, m, total_eur).
 *
 * @param list<array<string, mixed>> $rows
 * @return array{
 *   clients: array<string, list<float>>,
 *   clientTotals: array<string, float>,
 *   monthTotals: list<float>,
 *   total: float,
 *   chickenSpotTotal: float,
 *   chickenSpotShare: float
 * }
 */
function tiramii_pro_ca_year_grid(array $rows): array
{
    $clients = [];
    $monthTotals = array_fill(0, 12, 0.0);
    foreach ($rows as $r) {
        $name = trim((string) ($r['restaurant_name'] ?? ''));
        $m = (int) ($r['m'] ?? 0);
        if ($name === '' || $m < 1 || $m > 12) {
            continue;
        }
        $amount = round((float) ($r['total_eur'] ?? 0), 2);
        $clients[$name] ??= array_fill(0, 12, 0.0);
        $clients[$name][$m - 1] += $amount;
        $monthTotals[$m - 1] += $amount;
    }

    $clientTotals = array_map(static fn (array $months): float => round(array_sum($months), 2), $clients);
    arsort($clientTotals);
    $sorted = [];
    foreach (array_keys($clientTotals) as $name) {
        $sorted[$name] = $clients[$name];
    }

    $total = round(array_sum($monthTotals), 2);
    $chicken = 0.0;
    foreach ($clientTotals as $name => $t) {
        if (str_starts_with(mb_strtolower($name), 'chicken spot')) {
            $chicken += $t;
        }
    }

    return [
        'clients' => $sorted,
        'clientTotals' => $clientTotals,
        'monthTotals' => array_map(static fn (float $v): float => round($v, 2), $monthTotals),
        'total' => $total,
        'chickenSpotTotal' => round($chicken, 2),
        'chickenSpotShare' => $total > 0 ? round($chicken / $total * 100, 1) : 0.0,
    ];
}

/**
 * Clients à relancer : comparaison du mois de référence (dernier mois complet) avec le précédent.
 *
 * @param array<string, list<float>> $clients
 * @return list<array{name: string, type: string, before: float, after: float, change: float}>
 */
function tiramii_pro_ca_alerts(array $clients, int $refMonthIndex, float $dropThreshold = 0.2): array
{
    if ($refMonthIndex < 1 || $refMonthIndex > 11) {
        return [];
    }
    $alerts = [];
    foreach ($clients as $name => $months) {
        $before = (float) ($months[$refMonthIndex - 1] ?? 0);
        $after = (float) ($months[$refMonthIndex] ?? 0);
        if ($before <= 0) {
            continue;
        }
        $change = ($after - $before) / $before;
        if ($after <= 0) {
            $type = 'absent';
        } elseif ($change <= -$dropThreshold) {
            $type = 'baisse';
        } else {
            continue;
        }
        $alerts[] = [
            'name' => (string) $name,
            'type' => $type,
            'before' => round($before, 2),
            'after' => round($after, 2),
            'change' => round($change * 100, 1),
        ];
    }
    usort($alerts, static fn (array $a, array $b): int => $a['change'] <=> $b['change']);

    return $alerts;
}

/**
 * Dernier jour du mois (YYYY-MM) au format YYYY-MM-DD, ou null si invalide.
 */
function tiramii_pro_month_end_date(string $ym): ?string
{
    if (!preg_match('/^(\d{4})-(\d{2})$/', $ym, $m) || !checkdate((int) $m[2], 1, (int) $m[1])) {
        return null;
    }

    return (new DateTimeImmutable($ym . '-01'))->modify('last day of this month')->format('Y-m-d');
}

/**
 * @return list<string>
 */
function tiramii_pro_distinct_client_names(PDO $pdo): array
{
    $set = [];
    foreach (['pro_ca_entries', 'pro_invoices', 'pro_accounts'] as $table) {
        try {
            if ($table === 'pro_accounts') {
                $st = $pdo->query(
                    "SELECT DISTINCT restaurant_name AS n FROM pro_accounts
                     WHERE TRIM(restaurant_name) <> '' AND status IN ('active', 'pending')
                     ORDER BY n ASC"
                );
            } else {
                $st = $pdo->query(
                    'SELECT DISTINCT restaurant_name AS n FROM ' . $table . " WHERE TRIM(restaurant_name) <> '' ORDER BY n ASC"
                );
            }
            $rows = $st ? $st->fetchAll(PDO::FETCH_ASSOC) : [];
        } catch (Throwable) {
            $rows = [];
        }
        foreach ($rows as $r) {
            $n = trim((string) ($r['n'] ?? ''));
            if ($n !== '') {
                $set[$n] = true;
            }
        }
    }
    $names = array_keys($set);
    sort($names, SORT_STRING);

    return $names;
}

function tiramii_pro_invoice_prefix(string $restaurantName): string
{
    $slug = preg_replace('/[^A-Z0-9]/u', '', mb_strtoupper(mb_substr($restaurantName, 0, 12)));
    if ($slug === '') {
        $slug = 'CLI';
    }

    return 'FAC-' . $slug;
}

function tiramii_pro_excel_sheet_name(string $restaurantName): string
{
    $name = trim($restaurantName);
    if (mb_strlen($name) <= 31) {
        return $name;
    }

    return mb_substr($name, 0, 31);
}

/**
 * Montants TTC par mois (index 0 = janvier) pour une année.
 *
 * @return list<float>
 */
function tiramii_pro_monthly_ca_amounts(PDO $pdo, string $restaurantName, int $year = 2026): array
{
    $amounts = array_fill(0, 12, 0.0);
    try {
        $st = $pdo->prepare(
            'SELECT MONTH(ca_date) AS m, SUM(amount_eur) AS total
             FROM pro_ca_entries
             WHERE restaurant_name = ? AND YEAR(ca_date) = ?
             GROUP BY MONTH(ca_date)'
        );
        $st->execute([$restaurantName, $year]);
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $m = (int) ($row['m'] ?? 0);
            if ($m >= 1 && $m <= 12) {
                $amounts[$m - 1] = round((float) ($row['total'] ?? 0), 2);
            }
        }
    } catch (Throwable) {
        /* table absente */
    }

    return $amounts;
}

/**
 * @param list<float> $amounts
 * @return list<float>
 */
function tiramii_pro_fill_monthly_amount_defaults(array $amounts, int $clientIndex): array
{
    $templates = [
        [320, 280, 395, 410, 365, 342, 388, 425, 298, 372, 356, 401],
        [150, 165, 142, 178, 155, 188, 172, 195, 160, 184, 148, 176],
    ];
    $fallback = $templates[$clientIndex] ?? $templates[0];

    return array_map(
        static function (float $v, int $i) use ($fallback): float {
            if ($v > 0) {
                return $v;
            }

            return (float) ($fallback[$i] ?? 200);
        },
        $amounts,
        array_keys($amounts)
    );
}

/**
 * Définitions clients pour le tableur Excel (2 premiers noms pro connus).
 *
 * @return list<array{name: string, sheetName: string, invoicePrefix: string, monthlyAmounts: list<float>, paidMonths: list<int>}>
 */
function tiramii_pro_clients_for_excel(PDO $pdo, int $maxClients = 2): array
{
    $names = tiramii_pro_distinct_client_names($pdo);
    if ($names === []) {
        return tiramii_pro_clients_for_excel_from_json();
    }

    $clients = [];
    foreach (array_slice($names, 0, $maxClients) as $i => $name) {
        $monthly = tiramii_pro_fill_monthly_amount_defaults(
            tiramii_pro_monthly_ca_amounts($pdo, $name),
            $i
        );
        $clients[] = [
            'name' => $name,
            'sheetName' => tiramii_pro_excel_sheet_name($name),
            'invoicePrefix' => tiramii_pro_invoice_prefix($name),
            'monthlyAmounts' => $monthly,
            'paidMonths' => [],
        ];
    }

    return $clients;
}

/**
 * @return list<array{name: string, sheetName: string, invoicePrefix: string, monthlyAmounts: list<float>, paidMonths: list<int>}>
 */
function tiramii_pro_clients_for_excel_from_json(): array
{
    $path = dirname(__DIR__) . '/tools/pro-clients.json';
    if (!is_readable($path)) {
        return [];
    }
    $raw = json_decode((string) file_get_contents($path), true);
    if (!is_array($raw) || !isset($raw['clients']) || !is_array($raw['clients'])) {
        return [];
    }
    $out = [];
    foreach ($raw['clients'] as $c) {
        if (!is_array($c)) {
            continue;
        }
        $name = trim((string) ($c['name'] ?? ''));
        if ($name === '') {
            continue;
        }
        $amounts = $c['monthlyAmounts'] ?? [];
        if (!is_array($amounts)) {
            $amounts = [];
        }
        $monthly = [];
        for ($i = 0; $i < 12; $i++) {
            $monthly[] = isset($amounts[$i]) ? (float) $amounts[$i] : 0.0;
        }
        $paid = $c['paidMonths'] ?? [];
        if (!is_array($paid)) {
            $paid = [];
        }
        $out[] = [
            'name' => $name,
            'sheetName' => trim((string) ($c['sheetName'] ?? '')) ?: tiramii_pro_excel_sheet_name($name),
            'invoicePrefix' => trim((string) ($c['invoicePrefix'] ?? '')) ?: tiramii_pro_invoice_prefix($name),
            'monthlyAmounts' => tiramii_pro_fill_monthly_amount_defaults($monthly, count($out)),
            'paidMonths' => array_map('intval', $paid),
        ];
    }

    return $out;
}
