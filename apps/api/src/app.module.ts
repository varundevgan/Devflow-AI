import { Module } from "@nestjs/common";

import { ConfigModule } from "./config/config.module";
import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./infra/prisma/prisma.module";
import { UserModule } from "./modules/users/users.module";
import { AuthModule } from "./modules/auth/auth.module";
import { OrganizationModule } from "./modules/organizations/organizations.module";
import { ProjectsModule } from "./modules/projects/projects.module";
import { IssuesModule } from "./modules/issues/issues.module";
import { CommentsModule } from "./modules/comments/comments.module";
import { LabelsModule } from "./modules/labels/labels.module";
import { ActivitiesModule } from "./modules/activities/activities.module";

/**
 * Composition root. This module wires the application together and holds no
 * logic of its own; every capability arrives as an imported module.
 */
@Module({
  imports: [
    ConfigModule,
    HealthModule,
    PrismaModule,
    UserModule,
    AuthModule,
    OrganizationModule,
    ProjectsModule,
    IssuesModule,
    CommentsModule,
    LabelsModule,
    ActivitiesModule,
  ],
})
export class AppModule {}
