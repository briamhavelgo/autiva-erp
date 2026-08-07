import { Anton, Karla } from "next/font/google";

export const display = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display"
});

export const body = Karla({
  subsets: ["latin"],
  variable: "--font-body"
});
