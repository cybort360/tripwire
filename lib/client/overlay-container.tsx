"use client";
import { createContext, useContext, type RefObject } from "react";

export const OverlayContainer = createContext<RefObject<HTMLElement | null> | undefined>(undefined);
export const useOverlayContainer = () => useContext(OverlayContainer);
