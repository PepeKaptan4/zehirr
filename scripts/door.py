# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""The door of the offline lab (compose.offline.yaml): passes connections to the core's port 8080 and
does nothing else. It is the only container with two networks, because Docker can't publish a port
of an internal one. It reads no data, keeps none, and opens connections to the core only."""

import asyncio


async def pump(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    except OSError:
        pass
    finally:
        writer.close()


async def visit(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        core_reader, core_writer = await asyncio.open_connection("core", 8080)
    except OSError:
        writer.close()
        return
    await asyncio.gather(pump(reader, core_writer), pump(core_reader, writer))


async def main() -> None:
    server = await asyncio.start_server(visit, "0.0.0.0", 8080)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
