"use client";
export default function Error({ reset }: { reset: () => void }) {
  return <div className="wrap py-16"><h1 className="display text-5xl">Something went wrong.</h1><button className="btn btn-dark mt-4" onClick={reset}>Try again</button></div>;
}
