import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import dotenv from "dotenv"
import mongoose from "mongoose"
import { z } from "zod"
import { connectDB } from "../config/db.js"
import { Fixture } from "../models/Fixtures.js"

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) })

const seedFixtureSchema = z.strictObject({
  competition: z.string().trim().min(1).max(100),
  home: z.string().trim().min(1).max(100),
  away: z.string().trim().min(1).max(100),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((date) => {
      const parsed = new Date(`${date}T00:00:00.000Z`)
      return (
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === date
      )
    }),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  venue: z.string().trim().min(1).max(100),
})

const fixtureSeedSchema = z.array(seedFixtureSchema).min(1)

const run = async () => {
  const [confirmation, sourcePath] = process.argv.slice(2)
  if (confirmation !== "--apply" || !sourcePath) {
    throw new Error(
      "Usage: pnpm migrate && pnpm seed -- --apply seeds/fixtures.example.json",
    )
  }

  const packageRoot = fileURLToPath(new URL("../..", import.meta.url))
  const cwdPath = resolve(process.cwd(), sourcePath)
  const resolvedSourcePath = existsSync(cwdPath)
    ? cwdPath
    : resolve(packageRoot, sourcePath)

  const fixturesInput: unknown = JSON.parse(
    await readFile(resolvedSourcePath, "utf8"),
  )
  const result = fixtureSeedSchema.safeParse(fixturesInput)
  if (!result.success) {
    throw new Error(
      `Fixture seed file is invalid: ${JSON.stringify(z.flattenError(result.error).fieldErrors)}`,
    )
  }

  await connectDB()
  const operations = result.data.map((fixture) => {
    const document = { ...fixture, date: new Date(`${fixture.date}T00:00:00.000Z`) }
    return {
      updateOne: {
        filter: document,
        update: { $setOnInsert: document },
        upsert: true,
      },
    }
  })
  const outcome = await Fixture.bulkWrite(operations, { ordered: true })
  console.log(
    `Fixture seed complete: ${outcome.upsertedCount} added, ${operations.length - outcome.upsertedCount} already present.`,
  )
}

try {
  await run()
} catch (error) {
  console.error("Fixture seeding failed:", error)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
