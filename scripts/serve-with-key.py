#!/usr/bin/env python3
import argparse
import asyncio
import hmac
import secrets
import shutil
import socket
import subprocess
from urllib.parse import quote

REFUSAL = (
    b"HTTP/1.1 401 Unauthorized\r\n"
    b"Content-Type: application/json\r\n"
    b"Connection: close\r\n\r\n"
    b'{"error":{"message":"Missing or wrong API key","code":401}}'
)
HEAD_LIMIT = 64 * 1024


def lan_address():
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(("192.0.2.1", 9))
        return probe.getsockname()[0]
    finally:
        probe.close()


def pairing_link(address, port, key):
    return (
        "private-mind://add-hosted-model"
        f"?address={quote(f'{address}:{port}', safe='')}&key={quote(key, safe='')}"
    )


def show_as_qr_code(link):
    if not shutil.which("qrencode"):
        print("Install qrencode (brew install qrencode) to get a QR code here.")
        return
    subprocess.run(["qrencode", "-t", "ANSIUTF8", "-m", "2", link], check=False)


def carries_key(head, key):
    wanted = f"bearer {key}".encode()
    for line in head.split(b"\r\n")[1:]:
        name, _, value = line.partition(b":")
        if name.strip().lower() == b"authorization":
            given = value.strip()
            return hmac.compare_digest(given[:7].lower() + given[7:], wanted)
    return False


async def pipe(reader, writer):
    try:
        while chunk := await reader.read(65536):
            writer.write(chunk)
            await writer.drain()
    except OSError:
        pass
    finally:
        writer.close()


async def serve(phone_reader, phone_writer, upstream, key):
    try:
        head = await phone_reader.readuntil(b"\r\n\r\n")
    except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, OSError):
        phone_writer.close()
        return
    if not carries_key(head, key):
        phone_writer.write(REFUSAL)
        await phone_writer.drain()
        phone_writer.close()
        return
    try:
        server_reader, server_writer = await asyncio.open_connection(*upstream)
    except OSError:
        phone_writer.close()
        return
    server_writer.write(head)
    await asyncio.gather(
        pipe(phone_reader, server_writer), pipe(server_reader, phone_writer)
    )


async def main():
    parser = argparse.ArgumentParser(
        description="Put an API key in front of a local model server "
        "(Ollama, LM Studio, MLX) and offer it to phones on this network."
    )
    parser.add_argument("--upstream-port", type=int, default=11434)
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--key", default=None)
    parser.add_argument("--bind", default=None)
    args = parser.parse_args()
    key = args.key or secrets.token_urlsafe(24)
    address = args.bind or lan_address()
    server = await asyncio.start_server(
        lambda r, w: serve(r, w, ("127.0.0.1", args.upstream_port), key),
        address,
        args.port,
        limit=HEAD_LIMIT,
    )
    print(f"Address: {address}:{args.port}")
    print(f"API key: {key}")
    link = pairing_link(address, args.port, key)
    print(f"Or open this link on the phone, or scan the code: {link}")
    show_as_qr_code(link)
    async with server:
        await server.serve_forever()


asyncio.run(main())
