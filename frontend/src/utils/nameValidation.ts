export const NAME_VALIDATION_MESSAGE =
  "Use letters, numbers, and periods only."

const namePattern = /[A-Za-z0-9.]+/

export const getNameValidationError = (
  value: string,
  required: boolean,
) => {
  if (!value) {
    return required ? "Enter your name." : ""
  }
  return namePattern.exec(value)?.[0] === value
    ? ""
    : NAME_VALIDATION_MESSAGE
}
