export type ProjectInput = { name: string; baseUrl: string; description: string };
export type ProjectRecord = ProjectInput & { id: string; createdAt: Date; updatedAt: Date };
export interface ProjectRepository {
  create(input: ProjectInput): Promise<ProjectRecord>;
  list(): Promise<ProjectRecord[]>;
  findById(id: string): Promise<ProjectRecord | null>;
}
