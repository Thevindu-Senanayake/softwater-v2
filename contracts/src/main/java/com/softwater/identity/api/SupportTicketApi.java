package com.softwater.identity.api;

import java.util.UUID;

public interface SupportTicketApi {
    enum LinkType { APPROVAL_REQUEST, CORRECTION }

    enum State { PENDING, APPROVED_NOT_PROCESSED, PROCESSED, DECLINED }

    /** Lock the open or in-progress ticket and verify the registered owner's target in the same org. */
    UUID link(UUID ticketId, LinkType type, TicketLinkTarget owner, String targetType, UUID targetId);

    /** Mandatory owner transaction. Verify bean identity before recording the transition and its proof. */
    void updateLink(UUID linkId, TicketLinkTarget owner, State newState, String transitionRef);
}
