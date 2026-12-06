import type { Metadata } from "next";

import { Vertical } from "@/components/vertical/vertical";

import "../../vertical.css";

export const metadata: Metadata = {
  title: "NIGHT COLLECTOR · It Sees You",
  description: "Clip 2 of NIGHT COLLECTOR, a vertical sci-fi thriller series.",
};

export default function VerticalTwoPage() {
  return <Vertical manifest="/vertical-2/manifest.json" shot="clip-2" />;
}
