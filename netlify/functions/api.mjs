import { createApp } from "../../backend/dist/app.js"
import { connectDB } from "../../backend/dist/config/db.js"
import { getJwtSecret } from "../../backend/dist/utils/auth.js"
import { getSafepayConfig } from "../../backend/dist/utils/safepay.js"
import { createNetlifyHandler } from "./expressAdapter.mjs"

const ensureInitialized = async () => {
  getJwtSecret()
  getSafepayConfig()
  await connectDB()
}

let cachedHandler = null

export default async function handler(request, context) {
  if (!cachedHandler) {
    const app = createApp({ ensureDatabase: ensureInitialized })
    cachedHandler = createNetlifyHandler(app)
  }
  return cachedHandler(request, context)
}

export const config = {
  path: ["/api/*", "/healthz", "/socket.io/*"],
}
