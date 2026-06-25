"use client";

import { MemberRole, PlanMember } from "@tripplanner/core/schemas";

const ROLE_LABEL: Record<MemberRole, string> = {
  owner: "Owner",
  editor: "Editor",
  voter: "Voter",
  viewer: "Viewer"
};

const ROLE_HINT: Record<MemberRole, string> = {
  owner: "Full control — edits the itinerary, invites people, manages the trip.",
  editor: "Can edit the itinerary and add or remove places.",
  voter: "Can vote in polls and suggest changes, but not edit directly.",
  viewer: "Read-only access to the shared plan."
};

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

export function TripMembersPanel({ members }: { members: PlanMember[] }): React.ReactElement | null {
  if (members.length === 0) return null;
  return (
    <section className="card members-card">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Travelling together</span>
          <h3>Members &amp; roles</h3>
        </div>
        <span className="members-count">{members.length} people</span>
      </div>
      <ul className="member-list">
        {members.map((member) => (
          <li className="member-row" key={member.id}>
            <span className="avatar" style={{ background: member.color ?? "#475569" }}>{initials(member.name)}</span>
            <span className="member-main">
              <span className="member-name">{member.name}</span>
              {member.email && <span className="member-email">{member.email}</span>}
            </span>
            <span className={`role-badge ${member.role}`} title={ROLE_HINT[member.role]}>{ROLE_LABEL[member.role]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
