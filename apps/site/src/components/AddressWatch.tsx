"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { tellListeners } from "@/lib/address-bar";

/** A link of the menu changes only the address when its page is already open. The router tells about that here. */
export const AddressWatch = () => <Suspense><Watch /></Suspense>;

function Watch() {
  const params = useSearchParams();
  useEffect(tellListeners, [params]);
  return null;
}
