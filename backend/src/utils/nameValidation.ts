export const NAME_VALIDATION_MESSAGE =
  "Use letters, numbers, and periods only."

const namePattern = /[A-Za-z0-9.]+/

export const isValidName = (value: string) =>
  namePattern.exec(value)?.[0] === value
