"""Per-address development TLS. Only the public certificate leaves the host."""

import datetime as dt
import ipaddress, ssl, tempfile
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID, ExtendedKeyUsageOID


def certificates(folder, ip):
    folder.mkdir(parents=True, exist_ok=True)
    pem = folder / "server.pem"
    public = folder / "PLYT-LAN.cer"
    now = dt.datetime.now(dt.timezone.utc)
    addr = x509.IPAddress(ipaddress.ip_address(ip))
    try:
        root = x509.load_der_x509_certificate(public.read_bytes())
        cert = x509.load_pem_x509_certificate(pem.read_bytes())
        cert.verify_directly_issued_by(root)
        if (
            cert.not_valid_after_utc < now + dt.timedelta(days=1)
            or addr
            not in cert.extensions.get_extension_for_class(
                x509.SubjectAlternativeName
            ).value
        ):
            raise ValueError("renew")
    except (FileNotFoundError, ValueError, x509.ExtensionNotFound):
        signer = ec.generate_private_key(ec.SECP256R1())
        key = ec.generate_private_key(ec.SECP256R1())
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "PLYT LAN " + ip)])

        def base(subject, k):
            return (
                x509.CertificateBuilder()
                .subject_name(subject)
                .issuer_name(name)
                .serial_number(x509.random_serial_number())
                .public_key(k.public_key())
                .not_valid_before(now - dt.timedelta(minutes=5))
                .not_valid_after(now + dt.timedelta(days=90))
                .add_extension(
                    x509.SubjectKeyIdentifier.from_public_key(k.public_key()), False
                )
                .add_extension(
                    x509.AuthorityKeyIdentifier.from_issuer_public_key(
                        signer.public_key()
                    ),
                    False,
                )
            )

        root = (
            base(name, signer)
            .add_extension(x509.BasicConstraints(True, 0), True)
            .add_extension(
                x509.KeyUsage(
                    False, False, False, False, False, True, True, False, False
                ),
                True,
            )
            .sign(signer, hashes.SHA256())
        )
        leaf = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, ip)])
        cert = (
            base(leaf, key)
            .add_extension(x509.BasicConstraints(False, None), True)
            .add_extension(x509.SubjectAlternativeName([addr]), False)
            .add_extension(
                x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), False
            )
            .add_extension(
                x509.KeyUsage(
                    True, False, False, False, False, False, False, False, False
                ),
                True,
            )
            .sign(signer, hashes.SHA256())
        )
        # Never persist the CA signing key. A changed IP requires new client trust.
        public.write_bytes(root.public_bytes(serialization.Encoding.DER))
        pem.write_bytes(
            cert.public_bytes(serialization.Encoding.PEM)
            + key.private_bytes(
                serialization.Encoding.PEM,
                serialization.PrivateFormat.PKCS8,
                serialization.NoEncryption(),
            )
        )
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(pem)
    return context, root.fingerprint(hashes.SHA256()).hex(":").upper()
