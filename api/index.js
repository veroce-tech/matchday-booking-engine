import { createApp } from "../backend/dist/app.js"
import { connectDB } from "../backend/dist/config/db.js"
import { getJwtSecret } from "../backend/dist/utils/auth.js"
import { getSafepayConfig } from "../backend/dist/utils/safepay.js"

const ensureInitialized = async () => {
  getJwtSecret()
  getSafepayConfig()
  await connectDB()
}

const app = createApp({ ensureDatabase: ensureInitialized })

export default function handler(req, res) {
  return app(req, res)
}
