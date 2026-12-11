import { can } from "@/common/can";
import { PrismaService } from "@/infra/prisma/prisma.service";
import { Role } from "@devflow/db";
import { ForbiddenException, Injectable } from "@nestjs/common";
import { IssuesService } from "../issues/issues.service";

export type GetIssueActivitiesInput = {
  organizationId: string;
  projectId: string;
  issueId: string;
  role: Role;
};

@Injectable()
export class ActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly issuesService: IssuesService,
  ) {}

  async getIssueActivities(input: GetIssueActivitiesInput) {
    const { organizationId, projectId, issueId, role } = input;

    const canUser = can(role, "read", "activity");
    if (!canUser) throw new ForbiddenException("User is not allowed to perform this action");

    await this.issuesService.getIssue({ organizationId, projectId, issueId, role });

    return await this.prisma.activity.findMany({
      where: {
        issueId,
        organizationId,
      },
      select: {
        id: true,
        action: true,
        actorId: true,
        createdAt: true,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 100,
    });
  }
}
