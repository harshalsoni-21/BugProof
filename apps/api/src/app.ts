import Fastify, { type FastifyInstance } from "fastify";
import { z } from "zod";
import type { ProjectRepository } from "./projects/repository.js";
import { createProject, getProject, listProjects } from "./projects/service.js";

function getSafeClientStatusCode(error: unknown): number {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return 500;
  const statusCode = error.statusCode;
  return typeof statusCode === "number" && Number.isInteger(statusCode) && statusCode >= 400 && statusCode < 500 ? statusCode : 500;
}

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  baseUrl: z.string().trim().min(1).max(2048).url().refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
    } catch { return false; }
  }),
  description: z.string().trim().max(2000).default(""),
});

export function buildApp(projects?: ProjectRepository): FastifyInstance {
  const app = Fastify({ logger: true });
  app.get("/health", async () => ({ status: "ok", service: "bugproof-api" }));

  if (projects) {
    app.post("/api/projects", async (request, reply) => {
      const parsed = createProjectSchema.safeParse(request.body);
      if (!parsed.success) return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: "Project details are invalid." } });
      return reply.status(201).send({ data: await createProject(projects, parsed.data) });
    });
    app.get("/api/projects", async () => ({ data: await listProjects(projects) }));
    app.get<{ Params: { id: string } }>("/api/projects/:id", async (request, reply) => {
      const project = await getProject(projects, request.params.id);
      if (!project) return reply.status(404).send({ error: { code: "PROJECT_NOT_FOUND", message: "Project not found." } });
      return { data: project };
    });
  }

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error }, "Unhandled request error");
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      void reply.status(409).send({ error: { code: "CONFLICT", message: "A project with these details already exists." } });
      return;
    }
    const statusCode = getSafeClientStatusCode(error);
    const isClientError = statusCode < 500;
    void reply.status(statusCode).send({ error: { code: isClientError ? (statusCode === 400 ? "BAD_REQUEST" : "CLIENT_ERROR") : "INTERNAL_SERVER_ERROR", message: isClientError ? "The request could not be processed." : "An unexpected server error occurred." } });
  });
  return app;
}
