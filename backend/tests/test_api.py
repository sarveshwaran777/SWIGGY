from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    r = client.get('/health')
    assert r.status_code == 200
    assert r.json()['status'] == 'ok'


def test_login_and_me():
    # seeded admin
    r = client.post('/api/v1/auth/login', json={'email': 'admin@campuspass.demo', 'password': 'admin123'})
    assert r.status_code == 200, r.text
    token = r.json()['access_token']
    r2 = client.get('/api/v1/auth/me', headers={'Authorization': f'Bearer {token}'})
    assert r2.status_code == 200
    assert r2.json()['role'] == 'admin'
