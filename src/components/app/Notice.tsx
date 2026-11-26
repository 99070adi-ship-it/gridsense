import { one, type SearchParams } from "@/lib/filters";

export function Notice({ params }: { params: SearchParams }) {
  const saved = one(params.saved);
  const problem = one(params.problem);
  if (!saved && !problem) return null;
  return (
    <p
      role={problem ? "alert" : "status"}
      className={`mb-3 rounded-2xl p-3 text-sm ${problem ? "bg-fault/20" : "bg-good/20"}`}
    >
      {(problem ?? saved)!.slice(0, 300)}
    </p>
  );
}
