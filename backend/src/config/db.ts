import mongoose from "mongoose"

export const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI

  if (!mongoUri) {
    throw new Error(
      "The MongoDB connection is not configured. Set MONGO_URI to a valid connection string.",
    )
  }

  await mongoose.connect(mongoUri)
  console.log("MongoDB connection established.")
}
