import { CollectionView } from "@/components/views/CollectionView";
import { collections } from "@/data/collections";
export const metadata = { title: "FIT RAT" };
export default function Page() { return <CollectionView collection={collections[0]} />; }
