import dotenv from "dotenv";
import { createServer } from "./server";

dotenv.config();

const port = Number(process.env.PORT) || 4000;

const app = createServer();

app.listen(port, () => {
  console.log(`OpportunityOS backend running on port ${port}`);
});
