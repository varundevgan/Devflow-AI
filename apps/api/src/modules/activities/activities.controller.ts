import { Controller, Get, Param, Req, UseGuards } from "@nestjs/common";
import { AccessTokenGuard } from "../auth/access-token.guard";
import { OrganizationRequest, OrgMemberGuard } from "../organizations/org-member.guard";
import { PermissionGuard, RequirePermission } from "../organizations/permission.guard";
import { ActivitiesService } from "./activities.service";

@Controller("orgs/:orgId/projects/:projectId/issues/:issueId/activities")
export class ActivitiesController {
  constructor(private readonly activitiesService: ActivitiesService) {}

  @Get()
  @UseGuards(AccessTokenGuard, OrgMemberGuard, PermissionGuard)
  @RequirePermission("read", "activity")
  async getIssueActivities(
    @Req() request: OrganizationRequest,
    @Param("projectId") projectId: string,
    @Param("issueId") issueId: string,
  ) {
    const { organizationId, role } = request;
    return this.activitiesService.getIssueActivities({
      organizationId,
      projectId,
      issueId,
      role,
    });
  }
}
