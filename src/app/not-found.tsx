import Link from "next/link";
export default function NotFound() {
  return <div className="wrap py-16"><h1 className="display text-6xl">Page not found.</h1><Link href="/shop" className="btn btn-lime mt-4">Shop all</Link></div>;
}
