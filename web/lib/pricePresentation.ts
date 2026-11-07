/** Display labels for recorded menu estimates, not claims about live checkout prices. */
export function basketValueLabel(priceDataStale: boolean): string {
  return priceDataStale
    ? "Ориентировъчна изчислена стойност на кошницата"
    : "Изчислена стойност на кошницата";
}

export function savingsValueLabel(priceDataStale: boolean): string {
  return priceDataStale
    ? "Ориентировъчна разлика спрямо редовни цени"
    : "Изчислена разлика спрямо редовни цени";
}

export function basketPriceNotice(priceDataStale: boolean): string {
  return priceDataStale
    ? "Част от цените са остарели или непотвърдени. Сумата включва оценки и не е касова бележка."
    : "Сумата е изчислена по записани ценови данни, не е касова бележка или гаранция за текущите цени.";
}
