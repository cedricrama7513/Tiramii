import { readFile } from "node:fs/promises";

export const DOCUMENTS = {
  plan_action: "plan-action-ca-casa-dessert.md",
  catalogue: "catalogue-casa-dessert.md",
  suivi_factures_pro: "suivi-factures-restaurants-pro.md",
} as const;

export type DocumentId = keyof typeof DOCUMENTS;

export async function readDataFile(name: string): Promise<string> {
  return readFile(new URL(`./data/${name}`, import.meta.url), "utf8");
}

export type Prospect = {
  dept: string;
  nom: string;
  adresse: string;
  ville: string;
  cp: string;
  cuisine: string;
};

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        cur += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      cells.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  cells.push(cur);
  return cells;
}

export async function loadProspects(): Promise<Prospect[]> {
  const text = await readDataFile("restaurants-sans-dessert-priorite-92-93-94.csv");
  const [header, ...rows] = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const cols = parseCsvLine(header);
  const idx = (name: string) => cols.indexOf(name);
  return rows.map((line) => {
    const cells = parseCsvLine(line);
    const get = (name: string) => (cells[idx(name)] ?? "").trim();
    return {
      dept: get("dept"),
      nom: get("nom"),
      adresse: get("adresse"),
      ville: get("ville"),
      cp: get("cp"),
      cuisine: get("cuisine"),
    };
  });
}
