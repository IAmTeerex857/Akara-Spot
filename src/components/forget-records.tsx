"use client";

import { useEffect } from "react";
import { wipeSaved } from "@/lib/saved";

/** Put on every page shown to someone who is not signed in: removes the records kept on this device. */
export function ForgetRecords() {
  useEffect(() => void wipeSaved(), []);
  return null;
}
