import type { Metadata } from "next";

import { RelicHunters } from "@/components/relic/relic-hunters";

import "./relic.css";

export const metadata: Metadata = {
  title: "Neon Protocol: Relic Hunters",
  description:
    "An action-adventure game where every expedition can uncover treasure with real-world value. Enter the rift, explore the unknown, recover the relic.",
};

export default function Home() {
  return <RelicHunters />;
}
