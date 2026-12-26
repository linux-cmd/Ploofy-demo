# Ploofy log v1

A UTF-8 JSON object in this shape (minimal simulated example)

```json
{"version":1,"source":"simulated","samples":[
  {"t_ms":0,"expected_mps":1,"encoder_mps":0.98,"current_a":1.3},
  {"t_ms":100,"expected_mps":1,"encoder_mps":null,"current_a":1.2}
]}
```

All shown keys are required. Extra keys are ignored. Source is simulated or recorded, supplied by the producer. Use 2 to 10,000 ordered samples. Import limit is 2 MiB.

| Field | Meaning | Allowed |
|---|---|---|
| t_ms | elapsed milliseconds from run start | 0, 100, 200, … without gaps |
| expected_mps | commanded forward speed in m/s | number 0–10 |
| encoder_mps | measured forward speed in m/s | number 0–10 or null for unavailable |
| current_a | motor current magnitude in amperes | number 0–100 |

Each value holds until the next timestamp. Keep the clock and use null when only the encoder reading is missing. Zero means measured standstill. A whole missing row or unavailable current is unsupported. Speeds resume after a gap but integrated observed position stays unknown. The origin is 0 m.
