# Prints the local-only JWT secret and the two keys signed with it. Nothing here is a real credential.
import base64, hashlib, hmac, json, sys
SECRET = "local-test-only-secret-not-a-real-credential-0123456789"
def b64(b): return base64.urlsafe_b64encode(b).rstrip(b"=").decode()
def jwt(role):
    h = b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    p = b64(json.dumps({"role": role, "iss": "supabase-local", "iat": 1700000000, "exp": 4102444800}, separators=(",", ":")).encode())
    s = b64(hmac.new(SECRET.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest())
    return f"{h}.{p}.{s}"
what = sys.argv[1] if len(sys.argv) > 1 else "all"
if what == "secret": print(SECRET)
elif what == "anon": print(jwt("anon"))
elif what == "service": print(jwt("service_role"))
