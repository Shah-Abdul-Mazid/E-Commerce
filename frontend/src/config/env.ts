export const PROJECT_NAME = (
  import.meta.env.PROJECT_NAME ||
  import.meta.env.VITE_PROJECT_NAME ||
  'Shopno Drishti Studio'
).trim()

export const PROJECT_URL = (
  import.meta.env.PROJECT_URL ||
  import.meta.env.VITE_PROJECT_URL ||
  ''
)
  .trim()
  .replace(/\/+$/, '')
