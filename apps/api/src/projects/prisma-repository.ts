import type { PrismaClient } from "@prisma/client";
import type { ProjectInput, ProjectRecord, ProjectRepository } from "./repository.js";
export class PrismaProjectRepository implements ProjectRepository {
  constructor(private readonly prisma: PrismaClient) {}
  create(input: ProjectInput): Promise<ProjectRecord> { return this.prisma.project.create({ data: input }); }
  list(): Promise<ProjectRecord[]> { return this.prisma.project.findMany({ orderBy: { createdAt: "desc" } }); }
  findById(id: string): Promise<ProjectRecord | null> { return this.prisma.project.findUnique({ where: { id } }); }
}
