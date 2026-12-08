"""Dependency-free source contract checks for the MS Cloud upgrade."""
import ast
import pathlib
import unittest

SOURCE = pathlib.Path(__file__).parents[1] / 'app' / 'main.py'
TEXT = SOURCE.read_text(encoding='utf-8')
TREE = ast.parse(TEXT)


class UpgradeContractTests(unittest.TestCase):
    def test_backend_source_parses(self):
        self.assertIsInstance(TREE, ast.Module)

    def test_mqtt_storage_models_exist(self):
        classes = {n.name for n in TREE.body if isinstance(n, ast.ClassDef)}
        self.assertIn('MQTTTopic', classes)
        self.assertIn('MQTTMessage', classes)
        self.assertIn('Tag', classes)  # legacy DB compatibility

    def test_required_mqtt_routes_exist(self):
        routes = set()
        for node in TREE.body:
            if isinstance(node, ast.FunctionDef):
                for dec in node.decorator_list:
                    if isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute):
                        if isinstance(dec.func.value, ast.Name) and dec.func.value.id == 'app':
                            if dec.args and isinstance(dec.args[0], ast.Constant):
                                routes.add((dec.func.attr.upper(), dec.args[0].value))
        self.assertIn(('GET', '/api/mqtt/topics'), routes)
        self.assertIn(('GET', '/api/mqtt/messages'), routes)
        self.assertIn(('GET', '/api/mqtt/status'), routes)
        self.assertIn(('DELETE', '/api/gateways/{gateway_id}'), routes)

    def test_automatic_topic_discovery_and_worker_lock_are_present(self):
        self.assertIn("filter_by(gateway_id=gateway_id,topic=topic)", TEXT)
        self.assertIn('_mqtt_starting=set()', TEXT)
        self.assertIn('UniqueConstraint', TEXT)


    def test_plc_online_uses_fresh_telemetry_and_offline_live_layer(self):
        self.assertIn('PLC_DATA_TIMEOUT_SECONDS', TEXT)
        self.assertIn('def gateway_is_online', TEXT)
        self.assertIn("'live_value':t.last_value if online else offline_value(t.last_value)", TEXT)
        self.assertIn("'plc_status':'ONLINE' if online else 'OFFLINE'", TEXT)
        self.assertIn("return False if isinstance(parsed, bool) else (0 if isinstance(parsed, (int, float)) else '—')", TEXT)

    def test_passwords_are_not_returned_by_gateway_listing(self):
        start = TEXT.index("@app.get('/api/gateways')")
        end = TEXT.index("@app.post('/api/gateways'", start)
        listing = TEXT[start:end]
        self.assertNotIn('password_enc', listing)
        self.assertNotIn("'password':", listing)

    def test_v25_routes_and_retention(self):
        routes = set()
        for node in TREE.body:
            if isinstance(node, ast.FunctionDef):
                for dec in node.decorator_list:
                    if isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute) and isinstance(dec.func.value, ast.Name) and dec.func.value.id == 'app' and dec.args and isinstance(dec.args[0], ast.Constant):
                        routes.add((dec.func.attr.upper(), dec.args[0].value))
        for r in [('GET', '/api/branding'), ('GET', '/api/about'), ('PATCH', '/api/about'), ('POST', '/api/auth/change-credentials'),
                  ('GET', '/api/customers/{cid}/password'), ('PATCH', '/api/dashboards/{did}'), ('DELETE', '/api/dashboards/{did}')]:
            self.assertIn(r, routes)
        self.assertIn("APP_VERSION = '2.5.0'", TEXT)
        self.assertIn('def prune_topic_log', TEXT)
        self.assertIn('MESSAGE_LOG_LIMIT', TEXT)

    def test_customer_password_only_via_admin_endpoint(self):
        start = TEXT.index("def customer_dict")
        end = TEXT.index("def seed_admin")
        self.assertNotIn('password_enc', TEXT[start:end].replace("'has_password':bool(login and login.password_enc)", ''))


if __name__ == '__main__':
    unittest.main(verbosity=2)
