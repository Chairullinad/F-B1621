import { IngredientCreateForm } from "@/components/dashboard/ingredient-create-form";
import { getAddIngredientPageData } from "@/server/inventory";

export const dynamic = "force-dynamic";

export default async function AddIngredientPage({
  searchParams,
}: {
  searchParams?: Promise<{ target?: string }>;
}) {
  const [data, resolvedParams] = await Promise.all([
    getAddIngredientPageData(),
    searchParams ?? Promise.resolve({} as { target?: string }),
  ]);

  return (
    <IngredientCreateForm
      initialData={data}
      initialTarget={resolvedParams?.target}
    />
  );
}
