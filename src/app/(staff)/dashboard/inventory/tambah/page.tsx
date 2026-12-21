import { IngredientCreateForm } from "@/components/dashboard/ingredient-create-form";
import { getAddIngredientPageData } from "@/server/inventory";

export const dynamic = "force-dynamic";

export default async function AddIngredientPage() {
  const data = await getAddIngredientPageData();

  return <IngredientCreateForm initialData={data} />;
}
