# Kicks Architecture

Kicks is a MERN application written in TypeScript, organised as a monorepo containing a client, server and shared folder.

## Overall Structure

- `/client`: React + Vite single-page application.
- `/server`: Express + Node.js backend.
- `/shared`: Shared TypeScript types consumed by both client and server.

## Application Responsibilities

- The server exposes a REST API and owns all business logic.
- The client communicates with the server through the REST API.
- The client must never connect to or access the database directly.
- Shared types are maintained in `/shared` and consumed by both sides.

## Server Folder Organisation

- `/server/routes`: API route definitions.
- `/server/controllers`: Request handling and controller logic.
- `/server/models`: Database models.
- `/server/middleware`: Express middleware.
- `/server/services`: Business logic and service operations.

## Client Folder Organisation

- `/client/src/pages`: Application pages.
- `/client/src/features/[feature]`: Feature-specific components and functionality.
- `/client/src/components/ui`: Reusable UI primitives.

## Naming Conventions

- Use kebab-case for file names.
- Use PascalCase for React components and TypeScript types.
