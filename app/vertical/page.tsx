import type { Metadata } from "next";

import { Vertical } from "@/components/vertical/vertical";

import "../vertical.css";

export const metadata: Metadata = {
  title: "NIGHT COLLECTOR",
  description: "Trailer for NIGHT COLLECTOR, a vertical sci-fi thriller series.",
};

export default function VerticalPage() {
  return <Vertical />;
}
