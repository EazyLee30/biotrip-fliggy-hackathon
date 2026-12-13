"use client";

import { createPortal } from "react-dom";
import { Modal, type ModalProps } from "../zen-ui";

/** Keep sheets clear of carousel clipping, transformed ancestors and the bottom navigation. */
export function AppSheet(props: ModalProps) {
  const host =
    typeof document === "undefined" ? null : document.querySelector<HTMLElement>("[data-trip-page]");
  const sheet = <Modal {...props} />;
  return host ? createPortal(sheet, host) : sheet;
}
