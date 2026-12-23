package com.softwater.identity.testfixtures;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import com.softwater.identity.api.*;

public final class FakeSupportTicketApi implements SupportTicketApi {
    public record Link(UUID ticketId, LinkType type, TicketLinkTarget owner, String targetType,
                       UUID targetId, State state, String transitionRef) {}

    public final Map<UUID, Link> links = new HashMap<>();

    @Override
    public UUID link(UUID ticketId, LinkType type, TicketLinkTarget owner, String targetType, UUID targetId) {
        UUID id = new UUID(0, links.size() + 1L);
        State state = type == LinkType.CORRECTION ? State.PROCESSED : State.PENDING;
        links.put(id, new Link(ticketId, type, owner, targetType, targetId, state, null));
        return id;
    }

    @Override
    public void updateLink(UUID linkId, TicketLinkTarget owner, State newState, String transitionRef) {
        Link link = links.get(linkId);
        if (link == null || link.owner() != owner) throw new IllegalArgumentException("Unknown link or owner");
        boolean allowed = switch (link.state()) {
            case PENDING -> newState == State.APPROVED_NOT_PROCESSED || newState == State.DECLINED;
            case APPROVED_NOT_PROCESSED -> newState == State.PROCESSED;
            default -> false;
        };
        if (!allowed) throw new IllegalArgumentException("Invalid link transition");
        links.put(linkId, new Link(link.ticketId(), link.type(), owner, link.targetType(), link.targetId(),
                newState, transitionRef));
    }
}
