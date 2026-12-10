import { Module } from "@nestjs/common";
import { IssuesModule } from "../issues/issues.module";
import { OrganizationModule } from "../organizations/organizations.module";
import { ActivitiesController } from "./activities.controller";
import { ActivitiesService } from "./activities.service";

@Module({
  imports: [IssuesModule, OrganizationModule],
  providers: [ActivitiesService],
  controllers: [ActivitiesController],
})
export class ActivitiesModule {}
