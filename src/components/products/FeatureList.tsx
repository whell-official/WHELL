import type { ProductFeature } from "@/types/product";
import { Icon } from "@/components/shared/Icon";

export function FeatureList({ features }: { features: ProductFeature[] }) {
  if (!features.length) return <p className="m-auto p-6 text-center">Feature details are coming soon.</p>;
  return (
    <ul className="m-auto grid w-full max-w-lg gap-5 p-6 sm:p-10">
      {features.map((f) => (
        <li key={f.title} className="flex items-start gap-4 border-b border-current/20 pb-4">
          <Icon name={f.icon} size={34} />
          <div><h3 className="display text-2xl">{f.title}</h3><p className="text-sm opacity-90">{f.description}</p></div>
        </li>
      ))}
    </ul>
  );
}
