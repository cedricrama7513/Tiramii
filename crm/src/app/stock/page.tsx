import StockManager from "@/components/StockManager";
import { listIngredients } from "@/lib/stock";

export const metadata = { title: "Stock · CRM Casa Dessert" };

export default async function Stock() {
  const ingredients = await listIngredients();
  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h1>Stock ingrédients</h1>
      </div>
      <StockManager key={ingredients.map((i) => i.id).join(",")} initial={ingredients} />
    </>
  );
}
