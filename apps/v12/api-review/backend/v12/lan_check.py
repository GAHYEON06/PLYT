"""Check the IP and TLS material without binding a network listener."""

import ipaddress, sys, ssl, os, subprocess
from windows_runtime import ROOT
from lan_tls import certificates
from cryptography import x509
from cryptography.hazmat.primitives import serialization


def network_matches():
    command = """$ErrorActionPreference='Stop'
    $idx=[int]$env:PLYT_LAN_INDEX
    $net=Get-NetConnectionProfile -InterfaceIndex $idx
    $sha=[Security.Cryptography.SHA256]::Create()
    $id=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($net.Name))).Replace('-','')
    $ips=Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 | ForEach-Object { "$($_.IPAddress)/$($_.PrefixLength)" }
    if ($id -ne $env:PLYT_LAN_WIFI -or $env:PLYT_LAN_ADDRESS -notin $ips) {exit 1}"""
    return (
        subprocess.run(
            ["powershell.exe", "-NoProfile", "-Command", command],
            creationflags=subprocess.CREATE_NO_WINDOW,
            timeout=12,
        ).returncode
        == 0
    )


def verify(folder, ip):
    server, fingerprint = certificates(folder, ip)
    root = x509.load_der_x509_certificate((folder / "PLYT-LAN.cer").read_bytes())
    client = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    client.load_verify_locations(
        cadata=root.public_bytes(serialization.Encoding.PEM).decode()
    )
    a, b = ssl.MemoryBIO(), ssl.MemoryBIO()
    endpoints = [
        client.wrap_bio(a, b, server_hostname=ip),
        server.wrap_bio(b, a, server_side=True),
    ]
    for endpoint in endpoints * 3:
        try:
            endpoint.do_handshake()
        except ssl.SSLWantReadError:
            pass
    assert all(ep.cipher() for ep in endpoints)
    print("PASS trusted TLS handshake and IP match", endpoints[0].version())
    print("Public certificate", folder / "PLYT-LAN.cer")
    print("SHA-256", fingerprint)
    return client


if __name__ == "__main__":
    addr = ipaddress.IPv4Interface(sys.argv[1])
    verify(ROOT / "lan", str(addr.ip))
