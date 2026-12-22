import mongoose from "mongoose"

let pendingConnection: Promise<void> | null = null

export const resolveMongoUri = (): string | undefined => {
  const uri = process.env.MONGO_URI?.trim() || process.env.MONGODB_URI?.trim()
  return uri || undefined
}

const verifyReplicaSetOrSharded = async () => {
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 })
  if (typeof hello?.setName !== "string" && hello?.msg !== "isdbgrid") {
    await mongoose.disconnect()
    throw new Error(
      "MongoDB transactions require MONGO_URI (or MONGODB_URI) to connect to a replica set or sharded cluster.",
    )
  }
}

export const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return
  }

  if (pendingConnection) {
    await pendingConnection
    return
  }

  const mongoUri = resolveMongoUri()
  if (!mongoUri) {
    throw new Error(
      "The MongoDB connection is not configured. Set MONGO_URI (or MONGODB_URI) to a valid connection string.",
    )
  }

  pendingConnection = (async () => {
    await mongoose.connect(mongoUri)
    await verifyReplicaSetOrSharded()
    console.log("MongoDB connection established.")
  })()

  try {
    await pendingConnection
  } finally {
    pendingConnection = null
  }
}
