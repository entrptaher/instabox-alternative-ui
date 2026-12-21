import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import type { ClassValue } from 'clsx'

/** Joins class names; a later Tailwind class wins over an earlier one for the same property. */
export function cn(...inputs: Array<ClassValue>) {
  return twMerge(clsx(inputs))
}
