import server

handler = server.CareerConnectHandler

print("POST handler exists:",
      "do_POST" in handler.__dict__)

print("\nAvailable HTTP handlers:")

for name in handler.__dict__:
    if name.startswith("do_"):
        print(name)