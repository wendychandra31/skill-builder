import { prisma } from "@/lib/db";
import { cache } from "@/lib/redis";

export async function GET() {
  const cached = await cache.get("projects");
  if (cached) return Response.json(JSON.parse(cached));
  const projects = await prisma.project.findMany();
  await cache.set("projects", JSON.stringify(projects), "EX", 60);
  return Response.json(projects);
}
