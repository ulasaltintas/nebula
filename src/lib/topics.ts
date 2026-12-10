// A vocabulary of human topic names. Each constellation is labelled with the topic whose
// embedding sits closest to the cluster's centroid: zero-shot naming with no LLM needed.
export const TOPICS = [
  // computing
  'Distributed Systems', 'Databases and Storage', 'Operating Systems', 'Linux Internals', 'Systems Programming', 'Programming Languages',
  'Compilers', 'Algorithms', 'Software Architecture', 'Web Development', 'Frontend and UI', 'Mobile Apps', 'Developer Tools', 'Cloud Infrastructure',
  'DevOps and Containers', 'Networking', 'Performance and Observability', 'Scientific Computing', 'High Performance Computing', 'Open Source',
  // security
  'Web Security', 'Industrial Control Security', 'Network Security', 'Threat Modeling', 'Penetration Testing', 'Capture the Flag', 'Cryptography',
  'Phishing and Social Engineering', 'Malware Analysis', 'Reverse Engineering', 'Privacy', 'Security Engineering',
  // AI / data
  'Machine Learning', 'Deep Learning', 'Language Models', 'Embeddings and Search', 'Model Efficiency', 'Computer Vision', 'NLP', 'Data Visualization',
  'Data Engineering', 'Statistics', 'AI Research', 'Climate Modeling',
  // hardware
  'Embedded Systems', 'Microcontrollers', 'Internet of Things', 'Sensors and Electronics', 'Robotics', 'Edge AI', 'Hardware Hacking', 'Low Power Design',
  // making / creative
  'Game Development', 'Game Ideas', 'Procedural Generation', 'Graphics and Shaders', 'Side Projects', 'Product Ideas', 'Music', 'Music Tech', 'Photography',
  'Design', 'Writing', 'Art', 'Film and Series',
  // life
  'Life in Munich', 'Travel', 'Weekend Trips', 'Germany', 'Bureaucracy and Visas', 'Language Learning', 'Learning German', 'Food and Cooking', 'Recipes',
  'Turkish Food', 'Fitness', 'Running', 'Health', 'Sleep', 'Mental Health', 'Productivity', 'Habits', 'Career', 'Job Search', 'Interviews', 'Studying',
  'University', 'Research Papers', 'Finance', 'Housing', 'Relationships', 'Family', 'Friends', 'Books', 'Philosophy', 'History', 'Politics', 'Nature',
  'Outdoors', 'Surfing', 'Hiking', 'Cycling', 'Coffee', 'Beer Culture', 'Festivals', 'Shopping', 'Home and Garden', 'Pets', 'Cars',
]
