import type { Metadata } from "next";

import { Boulevard } from "@/components/boulevard/boulevard";

import "../boulevard.css";

export const metadata: Metadata = {
  title: "Midnight Holiday Boulevard",
  description:
    "A live, world-model holiday shopping street that lights up around what you are looking for.",
};

export default function Home() {
  return <Boulevard />;
}
