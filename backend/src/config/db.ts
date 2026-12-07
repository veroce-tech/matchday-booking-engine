import mongoose from "mongoose"

export const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI

  if (!mongoUri) {
    throw new Error(
      "The MongoDB connection is not configured. Set MONGO_URI to a valid connection string.",
    )
  }

  await mongoose.connect(mongoUri)
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 })
  if (typeof hello?.setName !== "string" && hello?.msg !== "isdbgrid") {
    await mongoose.disconnect()
    throw new Error(
      "MongoDB transactions require MONGO_URI to connect to a replica set or sharded cluster.",
    )
  }
  console.log("MongoDB connection established.")
}
