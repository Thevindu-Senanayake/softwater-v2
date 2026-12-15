package com.softwater.platform.api.crypto;

/** AES-GCM, key from env SOFTWATER_SECRET_KEY. Output is Base64 of iv||ciphertext||tag. Used for SMS API keys. */
public interface SecretCipher {
    String encrypt(String plain);

    String decrypt(String cipherText);
}
