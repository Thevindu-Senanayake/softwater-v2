package com.softwater.customers.api;

import java.util.UUID;

public record CustomerView(String cusId, UUID userId, String salutation, String name, String surname, String nic,
                           String newNic, String telephoneNumber, String profilePictureKey) {
}
