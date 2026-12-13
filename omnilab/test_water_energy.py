import json

from django.test import SimpleTestCase
from django.urls import reverse

from .water_energy import UnsupportedWaterEnergy, calculate_water_heating


class WaterEnergyModelTests(SimpleTestCase):
    def test_result_and_curve_share_the_same_energy_balance(self):
        result = calculate_water_heating(25, 20, 30)
        expected = 25 + 600 / (100 * 4.184)
        self.assertAlmostEqual(result['temperature_c'], expected)
        self.assertEqual(result['energy_j'], 600)
        self.assertEqual(result['points'][0]['temperature_c'], 25)
        self.assertAlmostEqual(result['points'][-1]['temperature_c'], result['temperature_c'])
        self.assertEqual(result['points'][-1]['time_s'], 30)

    def test_outside_bounds_are_rejected(self):
        for values in ((25, 0, 30), (25, 20, 121), (80, 100, 120),
                       (float('nan'), 20, 30), (25, True, 30)):
            with self.subTest(values=values), self.assertRaises(UnsupportedWaterEnergy):
                calculate_water_heating(*values)

    def test_api_rejects_unsupported_state_without_a_result(self):
        response = self.client.post(reverse('water_energy_result'),
                                    data=json.dumps({'start_c': 80, 'power_w': 100, 'duration_s': 120}),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 400)
        self.assertNotIn('temperature_c', response.json())

    def test_api_returns_bounded_reading(self):
        response = self.client.post(reverse('water_energy_result'),
                                    data=json.dumps({'start_c': 25, 'power_w': 20, 'duration_s': 30}),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['mass_g'], 100)
