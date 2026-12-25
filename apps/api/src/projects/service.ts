import type { ProjectInput, ProjectRecord, ProjectRepository } from "./repository.js";
export const createProject = (repository: ProjectRepository, input: ProjectInput): Promise<ProjectRecord> => repository.create(input);
export const listProjects = (repository: ProjectRepository): Promise<ProjectRecord[]> => repository.list();
export const getProject = (repository: ProjectRepository, id: string): Promise<ProjectRecord | null> => repository.findById(id);
